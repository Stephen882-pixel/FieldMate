import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';
import type { ChatInput, ChatStreamEvent } from '@fieldmate/shared';
import type { Request, Response } from 'express';
import { createClient, runTurn, type Entry } from '../agent/loop.ts';
import { systemPrompt } from '../agent/prompt.ts';
import { Agent } from '../db/models.ts';
import { HttpError } from '../errors.ts';
import { chatInput, id } from '../schemas.ts';
import * as conversations from '../services/conversations.ts';

/** Conversations with a reply in progress. Two at once would mix up their tool calls. */
const busy = new Set<number>();

export async function create(req: Request, res: Response) {
  res.status(201).json(await conversations.createConversation(req.agentId));
}

export async function list(req: Request, res: Response) {
  res.json(await conversations.listConversations(req.agentId));
}

export async function history(req: Request, res: Response) {
  res.json(await conversations.getHistory(req.agentId, id.parse(req.params.id)));
}

/** Takes typed text or a button press, and streams the reply as Server-Sent Events. */
export async function sendMessage(req: Request, res: Response) {
  const input = chatInput.parse(req.body);
  const conversation = await conversations.getConversation(req.agentId, id.parse(req.params.id));
  const agent = await Agent.findByPk(req.agentId);
  if (!agent) throw new HttpError(401, 'Please log in');
  const client = createClient();

  if (busy.has(conversation.id)) throw new HttpError(409, 'Wait for the current reply to finish');
  busy.add(conversation.id);

  // Stop paying for a reply nobody is reading once the user leaves.
  const abort = new AbortController();
  res.on('close', () => abort.abort());

  const send = (event: ChatStreamEvent) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  try {
    const { cards, done } = await conversations.getCards(agent.id, conversation.id);
    const activeCard = input.kind === 'action' ? input.surfaceId : input.card?.surfaceId;
    const isOpen = activeCard && cards.getSurface(activeCard) && !done.has(activeCard);
    if (input.kind === 'action' && !isOpen) throw new HttpError(409, 'This card is already done');

    if (conversation.title === 'New chat' && input.kind === 'text') {
      conversation.title = input.text.slice(0, 60);
    }
    const entry = toEntry(input);
    const data = input.kind === 'action' ? input.data : input.card?.data;
    if (isOpen && data !== undefined) {
      // Keep what the user filled in, so the card looks the same when the chat is reopened.
      const message: AgentToRendererMessage = {
        version: '1.0',
        updateDataModel: { surfaceId: activeCard, path: '/', value: data },
      };
      cards.apply(message);
      entry.display.push({ type: 'a2ui', message });
    }
    await conversations.saveEntries(conversation, [entry]);
    const messages = await conversations.getModelMessages(conversation.id);

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    await runTurn(client, {
      agentId: agent.id,
      messages: [{ role: 'system', content: systemPrompt(agent.name) }, ...messages],
      cards,
      pressedCard: input.kind === 'action' ? activeCard : undefined,
      signal: abort.signal,
      send,
      save: (entries) => conversations.saveEntries(conversation, entries),
      warn: (message) => req.log.warn(message),
    });
    send({ type: 'done' });
  } catch (error) {
    if (!res.headersSent) throw error;
    // The stream has started, so it is too late for an error status. Tell the client in-stream.
    if (!abort.signal.aborted) {
      req.log.error(error);
      send({ type: 'error', message: 'The assistant could not finish. Try again.' });
    }
  } finally {
    busy.delete(conversation.id);
  }
  res.end();
}

/** Puts the user's input in words the model knows. The system prompt explains the [ui_] labels. */
function toEntry(input: ChatInput): Entry {
  if (input.kind === 'action') {
    const { surfaceId, name, context, data } = input;
    const action = JSON.stringify({ surfaceId, name, context, data });
    return { payload: { role: 'user', content: `[ui_action] ${action}` }, display: [] };
  }
  const { text, card } = input;
  const content = card ? `${text}\n\n[ui_state] ${JSON.stringify(card)}` : text;
  return { payload: { role: 'user', content }, display: [{ type: 'text', text }] };
}
