import type { ChatMessage, ChatStreamEvent } from '@fieldmate/shared';

export type Message = Pick<ChatMessage, 'role' | 'text'> & {
  /** True while the text is still arriving. */
  open?: boolean;
};

/** Reads Server-Sent Events. One event can arrive in pieces, and one piece can hold several. */
export async function* readEvents(stream: ReadableStream<string>): AsyncGenerator<ChatStreamEvent> {
  const reader = stream.getReader(); // Safari can't loop over a stream directly.
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const events = buffer.split('\n\n');
    buffer = events.pop()!; // The last part is unfinished, or empty.
    for (const event of events) yield JSON.parse(event.replace(/^data: /, ''));
  }
}

/** Adds streamed text to the message being written, or starts a new one. */
export function addEvent(messages: Message[], event: ChatStreamEvent): Message[] {
  const last = messages.at(-1);
  const current = last?.open ? last : undefined;
  if (event.type === 'text-delta') {
    if (!current) return [...messages, { role: 'agent', text: event.text, open: true }];
    return [...messages.slice(0, -1), { ...current, text: current.text + event.text }];
  }
  if (event.type === 'text-done' && current) {
    return [...messages.slice(0, -1), { role: 'agent', text: current.text }];
  }
  return messages;
}
