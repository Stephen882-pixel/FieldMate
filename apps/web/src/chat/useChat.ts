import type { ChatInput, ChatMessage, Conversation } from '@fieldmate/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { get, post, postForStream } from '../api.ts';
import type { Cards } from './cards.ts';
import { addEvent, fromHistory, readEvents, type Item } from './stream.ts';

export type Chat = ReturnType<typeof useChat>;

/** The chat's state. It lives in the layout, so it survives closing the chat and changing pages. */
export function useChat() {
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState('');
  /** What the assistant is doing, or null when it is waiting for the user. */
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const conversationId = useRef<number>(undefined);
  const history = useRef<Promise<void>>(undefined);
  const reply = useRef<AbortController>(undefined);
  /** The cards hold their own state, such as half-filled forms, so they live outside React's. */
  const cards = useRef<Cards>(undefined);
  /** Always the newest `run`, for button presses on cards drawn long ago. */
  const press = useRef<(input: ChatInput) => void>(undefined);

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { hash, search } = useLocation();
  const isOpen = hash === '#chat';

  async function getCards() {
    const { Cards } = await import('./cards.ts');
    return (cards.current ??= new Cards((input) => press.current?.(input)));
  }

  /** Continues the latest conversation. Only asks the server the first time. */
  function loadHistory() {
    history.current ??= (async () => {
      const [latest] = await get<Conversation[]>('/conversations');
      if (!latest) return;
      const earlier = await get<ChatMessage[]>(`/conversations/${latest.id}/messages`);
      conversationId.current = latest.id;
      const cards = await getCards();
      for (const part of earlier.flatMap((message) => message.parts)) {
        if (part.type === 'a2ui') cards.apply(part.message);
      }
      setItems((current) => [...fromHistory(earlier), ...current]);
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

  function send(text: string) {
    setItems((current) => [...current, { type: 'text', role: 'user', text }]);
    // If the user is busy with a card, tell the assistant what is on it.
    const open = items.findLast((item) => item.type === 'card' && !item.done);
    const card = open?.type === 'card' ? cards.current?.changes(open.surfaceId) : undefined;
    void run({ kind: 'text', text, ...(card?.data !== undefined && { card }) });
  }

  /** Sends typed text or a button press, and shows the reply as it arrives. */
  async function run(input: ChatInput) {
    const controller = new AbortController();
    reply.current = controller;
    setStatus('Thinking…');
    setError(null);
    try {
      await loadHistory();
      conversationId.current ??= (await post<Conversation>('/conversations', {})).id;
      const path = `/chat/${conversationId.current}/messages`;
      const stream = await postForStream(path, input, controller.signal);
      const cards = await getCards();

      let finished = false;
      for await (const event of readEvents(stream)) {
        if (event.type === 'error') throw new Error(event.message);
        if (event.type === 'done') finished = true;
        if (event.type === 'tool-status') setStatus(event.text);
        if (event.type === 'a2ui') cards.apply(event.message);
        setItems((current) => addEvent(current, event));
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

  press.current = (input) => {
    if (!status) void run(input);
  };

  /** Opens the chat with a message already sent, or typed in if a reply is still coming. */
  function ask(text: string) {
    open();
    if (status) setDraft(text);
    else send(text);
  }

  function startNew() {
    reply.current?.abort();
    conversationId.current = undefined;
    history.current = Promise.resolve();
    cards.current = undefined;
    setItems([]);
    setStatus(null);
    setError(null);
  }

  return {
    isOpen,
    items,
    getCard: (surfaceId: string) => cards.current?.get(surfaceId),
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
