import type { ChatMessage, ChatPart, ChatStreamEvent } from '@fieldmate/shared';

/** One thing in the thread: a text bubble, or the place where a card is drawn. */
export type Item =
  | {
      type: 'text';
      role: ChatMessage['role'];
      text: string;
      /** True while the text is still arriving. */
      open?: boolean;
    }
  | { type: 'card'; surfaceId: string; done?: boolean };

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

/** Adds one streamed event to the thread. */
export function addEvent(items: Item[], event: ChatStreamEvent): Item[] {
  const last = items.at(-1);
  const writing = last?.type === 'text' && last.open ? last : undefined;

  if (event.type === 'text-delta') {
    if (!writing) return [...items, { type: 'text', role: 'agent', text: event.text, open: true }];
    return [...items.slice(0, -1), { ...writing, text: writing.text + event.text }];
  }
  if (event.type === 'text-done' && writing) {
    return [...items.slice(0, -1), { ...writing, open: false }];
  }
  if (event.type === 'a2ui' || event.type === 'surface-done') return addCardPart(items, event);
  return items;
}

/** Builds the thread of an earlier conversation. */
export function fromHistory(messages: ChatMessage[]): Item[] {
  return messages.reduce<Item[]>(
    (items, { role, parts }) =>
      parts.reduce<Item[]>(
        (items, part) =>
          part.type === 'text'
            ? [...items, { type: 'text', role, text: part.text }]
            : addCardPart(items, part),
        items,
      ),
    [],
  );
}

/**
 * A card has one place in the thread, where it was created. Later messages change the card itself,
 * which cards.ts takes care of.
 */
function addCardPart(items: Item[], part: Exclude<ChatPart, { type: 'text' }>): Item[] {
  if (part.type === 'surface-done') {
    return items.map((item) =>
      item.type === 'card' && item.surfaceId === part.surfaceId ? { ...item, done: true } : item,
    );
  }
  const { message } = part;
  if ('createSurface' in message) {
    return [...items, { type: 'card', surfaceId: message.createSurface.surfaceId }];
  }
  if ('deleteSurface' in message) {
    const { surfaceId } = message.deleteSurface;
    return items.filter((item) => item.type !== 'card' || item.surfaceId !== surfaceId);
  }
  return items;
}
