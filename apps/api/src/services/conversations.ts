import type { ChatMessage } from '@fieldmate/shared';
import type { Entry } from '../agent/loop.ts';
import { ui } from '../agent/ui.ts';
import { ChatEvent, Conversation } from '../db/models.ts';
import { HttpError } from '../errors.ts';

/** How many stored messages the model gets to see. Older ones are left out. */
const MODEL_MEMORY = 60;

export function createConversation(agentId: number) {
  return Conversation.create({ agentId });
}

export function listConversations(agentId: number) {
  return Conversation.findAll({ where: { agentId }, order: [['updatedAt', 'DESC']], limit: 50 });
}

export async function getConversation(agentId: number, id: number) {
  const conversation = await Conversation.findOne({ where: { id, agentId } });
  if (!conversation) throw new HttpError(404, 'Conversation not found');
  return conversation;
}

/** What the user saw, in order. Replaying the parts rebuilds the cards too. */
export async function getHistory(agentId: number, id: number): Promise<ChatMessage[]> {
  await getConversation(agentId, id);
  const events = await ChatEvent.findAll({
    where: { conversationId: id },
    order: [['id', 'ASC']],
  });
  return events
    .filter((event) => event.display.length > 0)
    .map(({ id, role, display }) => ({ id, role, parts: display }));
}

export async function getModelMessages(conversationId: number) {
  const events = await ChatEvent.findAll({
    where: { conversationId },
    order: [['id', 'DESC']],
    limit: MODEL_MEMORY,
  });
  const messages = events.reverse().map((event) => event.payload);
  // Start at a user message, because a tool result without its tool call is rejected.
  return messages.slice(messages.findIndex((message) => message.role === 'user'));
}

/** Rebuilds the cards as they are on the user's screen, and which of them are finished. */
export async function getCards(agentId: number, id: number) {
  const parts = (await getHistory(agentId, id)).flatMap((message) => message.parts);
  const cards = ui.createState();
  const done = new Set<string>();
  for (const part of parts) {
    if (part.type === 'a2ui') cards.apply(part.message);
    if (part.type === 'surface-done') done.add(part.surfaceId);
  }
  return { cards, done };
}

export async function saveEntries(conversation: Conversation, entries: Entry[]) {
  await ChatEvent.bulkCreate(
    entries.map(({ payload, display }) => ({
      conversationId: conversation.id,
      role: payload.role === 'user' ? ('user' as const) : ('agent' as const),
      payload,
      display,
    })),
  );
  conversation.changed('updatedAt', true);
  await conversation.save();
}
