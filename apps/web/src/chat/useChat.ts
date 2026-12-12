import type { ChatMessage, Conversation } from '@fieldmate/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { get, post, postForStream } from '../api.ts';
import { addEvent, readEvents, type Message } from './stream.ts';

export type Chat = ReturnType<typeof useChat>;

/** The chat's state. It lives in the layout, so it survives closing the chat and changing pages. */
export function useChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  /** What the assistant is doing, or null when it is waiting for the user. */
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const conversationId = useRef<number>(undefined);
  const history = useRef<Promise<void>>(undefined);
  const reply = useRef<AbortController>(undefined);

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { hash, search } = useLocation();
  const isOpen = hash === '#chat';

  /** Continues the latest conversation. Only asks the server the first time. */
  function loadHistory() {
    history.current ??= (async () => {
      const [latest] = await get<Conversation[]>('/conversations');
      if (!latest) return;
      const earlier = await get<ChatMessage[]>(`/conversations/${latest.id}/messages`);
      conversationId.current = latest.id;
      setMessages((current) => [...earlier, ...current]);
    })();
    // After a failure, let the next attempt try again.
    history.current.catch(() => (history.current = undefined));
    return history.current;
  }

  useEffect(() => {
    if (isOpen) loadHistory().catch((error: Error) => setError(error.message));
  }, [isOpen]);

  // The chat is open while the address ends in #chat, so a phone's back button closes it.
  function open() {
    if (!isOpen) void navigate({ search, hash: 'chat' });
  }
  function close() {
    void navigate({ search, hash: '' }, { replace: true });
  }

  async function send(text: string) {
    const controller = new AbortController();
    reply.current = controller;
    setMessages((current) => [...current, { role: 'user', text }]);
    setStatus('Thinking…');
    setError(null);
    try {
      await loadHistory();
      conversationId.current ??= (await post<Conversation>('/conversations', {})).id;
      const path = `/chat/${conversationId.current}/messages`;
      const stream = await postForStream(path, { kind: 'text', text }, controller.signal);

      let finished = false;
      for await (const event of readEvents(stream)) {
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'done') finished = true;
        if (event.type === 'tool-status') setStatus(event.text);
        setMessages((current) => addEvent(current, event));
      }
      if (!finished) throw new Error('The connection was lost. Try again.');
    } catch (error) {
      if (controller.signal.aborted) return;
      setError((error as Error).message);
    }
    setStatus(null);
    // The assistant may have changed something the other screens show.
    void queryClient.invalidateQueries();
  }

  /** Opens the chat with a message already sent, or typed in if a reply is still coming. */
  function ask(text: string) {
    open();
    if (status) setDraft(text);
    else void send(text);
  }

  function startNew() {
    reply.current?.abort();
    conversationId.current = undefined;
    history.current = Promise.resolve();
    setMessages([]);
    setStatus(null);
    setError(null);
  }

  return {
    isOpen,
    messages,
    draft,
    status,
    error,
    setDraft,
    open,
    close,
    send,
    ask,
    startNew,
  };
}
