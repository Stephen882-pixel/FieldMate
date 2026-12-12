import type { ChatStreamEvent } from '@fieldmate/shared';
import type { Request, Response } from 'express';
import { createClient, runTurn } from '../agent/loop.ts';
import { systemPrompt } from '../agent/prompt.ts';
import { Agent } from '../db/models.ts';
import { HttpError } from '../errors.ts';
import { chatMessageInput, id } from '../schemas.ts';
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

/** Takes one user message and streams the reply as Server-Sent Events. */
export async function sendMessage(req: Request, res: Response) {
  const { text } = chatMessageInput.parse(req.body);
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
    if (conversation.title === 'New chat') conversation.title = text.slice(0, 60);
    await conversations.saveMessages(conversation, [{ role: 'user', content: text }]);
    const messages = await conversations.getModelMessages(conversation.id);

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    await runTurn(client, {
      agentId: agent.id,
      messages: [{ role: 'system', content: systemPrompt(agent.name) }, ...messages],
      signal: abort.signal,
      send,
      save: (step) => conversations.saveMessages(conversation, step),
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
