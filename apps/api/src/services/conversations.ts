import type { ChatMessage } from '@fieldmate/shared';
import type { ChatCompletionMessageParam } from 'openai/resources';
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

/** The messages a person would see, without the tool traffic. */
export async function getHistory(agentId: number, id: number): Promise<ChatMessage[]> {
  await getConversation(agentId, id);
  const events = await ChatEvent.findAll({
    where: { conversationId: id, kind: 'text' },
    order: [['id', 'ASC']],
  });
  return events.map(({ id, role, payload }) => ({ id, role, text: String(payload.content) }));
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

export async function saveMessages(
  conversation: Conversation,
  messages: ChatCompletionMessageParam[],
) {
  await ChatEvent.bulkCreate(
    messages.map((message) => ({
      conversationId: conversation.id,
      role: message.role === 'user' ? ('user' as const) : ('agent' as const),
      kind: message.role !== 'tool' && message.content ? ('text' as const) : ('tool' as const),
      payload: message,
    })),
  );
  conversation.changed('updatedAt', true);
  await conversation.save();
}
