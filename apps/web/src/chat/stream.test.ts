import type { ChatStreamEvent } from '@fieldmate/shared';
import { expect, test } from 'vitest';
import { addEvent, readEvents, type Message } from './stream.ts';

const recorded: ChatStreamEvent[] = [
  { type: 'text-delta', text: 'Let me ' },
  { type: 'text-delta', text: 'look.' },
  { type: 'text-done' },
  { type: 'tool-status', text: 'Fetching your leads…' },
  { type: 'text-delta', text: 'You have 24 leads.\n\nWant the list?' },
  { type: 'text-done' },
  { type: 'done' },
];
const wire = recorded.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');

test.each([1, 7, 10_000])('reads events that arrive %i characters at a time', async (size) => {
  const pieces = wire.match(new RegExp(`[^]{1,${size}}`, 'g'))!;
  const stream = new ReadableStream<string>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece);
      controller.close();
    },
  });
  const events: ChatStreamEvent[] = [];
  for await (const event of readEvents(stream)) events.push(event);
  expect(events).toEqual(recorded);
});

test('builds the conversation in order', () => {
  const start: Message[] = [{ role: 'user', text: 'My leads' }];
  expect(recorded.reduce(addEvent, start)).toEqual([
    { role: 'user', text: 'My leads' },
    { role: 'agent', text: 'Let me look.' },
    { role: 'agent', text: 'You have 24 leads.\n\nWant the list?' },
  ]);
});
