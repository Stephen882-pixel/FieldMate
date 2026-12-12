import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { ChevronLeft, SendHorizontal, Sparkles, SquarePen } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useOnline } from '../useOnline.ts';
import { Markdown } from './Markdown.tsx';
import type { Chat } from './useChat.ts';

const SUGGESTIONS = [
  { label: 'My leads', message: 'Show my leads' },
  { label: 'Commissions', message: 'How much have I earned this month?' },
  { label: 'Register lead', message: 'Register a new lead' },
  { label: 'Raise ticket', message: 'Raise a support ticket' },
];

export default function ChatPanel({ chat }: { chat: Chat }) {
  const { items, draft, status, error } = chat;
  const online = useOnline();
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = items.at(-1);
  const isWriting = last?.type === 'text' && last.open;
  const isBusy = status !== null;
  const canSend = online && !isBusy;

  useEffect(() => {
    input.current?.focus();
  }, []);

  // The thread stays at the bottom by itself, unless the user has scrolled up to read.
  // Sending something always brings them back down.
  useEffect(() => {
    if (isBusy) thread.current?.scrollTo(0, 0);
  }, [isBusy]);

  function submit() {
    const text = draft.trim();
    if (!text || !canSend) return;
    chat.setDraft('');
    chat.send(text);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <aside
      className="chat"
      role="dialog"
      aria-label="FieldMate assistant"
      onKeyDown={(event) => event.key === 'Escape' && chat.close()}
    >
      <header className="chat-header">
        <button className="icon-button" aria-label="Close chat" onClick={chat.close}>
          <ChevronLeft size={22} aria-hidden />
        </button>
        <span className="chat-avatar">
          <Sparkles size={18} aria-hidden />
        </span>
        <div className="grow">
          <strong>FieldMate</strong>
          <p className="chat-presence">AI assistant · {online ? 'online' : 'offline'}</p>
        </div>
        <button className="icon-button" aria-label="New chat" onClick={chat.startNew}>
          <SquarePen size={20} aria-hidden />
        </button>
      </header>

      <div className="thread" ref={thread}>
        <div className="thread-items" role="log">
          {items.length === 0 && (
            <p className="bubble">
              Hi. I can register leads, look up leads and customers, add up your commissions, and
              raise tickets or disputes. What do you need?
            </p>
          )}
          <MarkdownComponentContext value={Markdown}>
            {items.map((item, i) => {
              if (item.type === 'card') {
                const surface = chat.getCard(item.surfaceId);
                return (
                  // inert: no clicks while a reply is coming, or after the card was submitted.
                  <div
                    key={item.surfaceId}
                    className={item.done ? 'card-slot card-done' : 'card-slot'}
                    inert={item.done || isBusy}
                  >
                    {surface && <A2uiSurface surface={surface} />}
                  </div>
                );
              }
              return item.role === 'user' ? (
                <p key={i} className="bubble bubble-user">
                  {item.text}
                </p>
              ) : (
                <div key={i} className="bubble">
                  <Markdown markdown={item.text} />
                </div>
              );
            })}
          </MarkdownComponentContext>
          {status && !isWriting && (
            <p className="chat-status" role="status">
              {status}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="suggestions">
        {SUGGESTIONS.map(({ label, message }) => (
          <button key={label} disabled={!canSend} onClick={() => chat.send(message)}>
            {label}
          </button>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={input}
          rows={1}
          aria-label="Message FieldMate"
          placeholder={online ? 'Message FieldMate…' : 'You are offline. Chat needs a connection.'}
          value={draft}
          disabled={!online}
          onChange={(event) => chat.setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button aria-label="Send" disabled={!canSend || !draft.trim()}>
          <SendHorizontal size={20} aria-hidden />
        </button>
      </form>
    </aside>
  );
}
