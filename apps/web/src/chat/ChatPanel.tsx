import { ChevronLeft, SendHorizontal, Sparkles, SquarePen } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import Markdown from 'react-markdown';
import { useOnline } from '../useOnline.ts';
import type { Chat } from './useChat.ts';

const SUGGESTIONS = [
  { label: 'My leads', message: 'Show my leads' },
  { label: 'Commissions', message: 'How much have I earned this month?' },
  { label: 'Register lead', message: 'Register a new lead' },
  { label: 'Raise ticket', message: 'Raise a support ticket' },
];

export default function ChatPanel({ chat }: { chat: Chat }) {
  const { messages, draft, status, error } = chat;
  const online = useOnline();
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const canSend = online && status === null;

  useEffect(() => {
    input.current?.focus();
  }, []);

  // The thread stays at the bottom by itself, unless the user has scrolled up to read.
  // Sending a message always brings them back down.
  const sent = messages.filter((message) => message.role === 'user').length;
  useEffect(() => {
    thread.current?.scrollTo(0, 0);
  }, [sent]);

  function submit() {
    const text = draft.trim();
    if (!text || !canSend) return;
    chat.setDraft('');
    void chat.send(text);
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
          {messages.length === 0 && (
            <p className="bubble">
              Hi. I can register leads, look up leads and customers, add up your commissions, and
              raise tickets or disputes. What do you need?
            </p>
          )}
          {messages.map((message, i) =>
            message.role === 'user' ? (
              <p key={i} className="bubble bubble-user">
                {message.text}
              </p>
            ) : (
              <div key={i} className="bubble">
                {/* No images: loading one would tell its server what the assistant wrote. */}
                <Markdown disallowedElements={['img']}>{message.text}</Markdown>
              </div>
            ),
          )}
          {status && !messages.at(-1)?.open && (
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
          <button key={label} disabled={!canSend} onClick={() => void chat.send(message)}>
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
