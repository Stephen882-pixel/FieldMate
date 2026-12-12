import type { ChatStreamEvent } from '@fieldmate/shared';
import { expect, test } from 'vitest';
import { addEvent, fromHistory, readEvents, type Item } from './stream.ts';

const catalogId = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
const create = (surfaceId: string) =>
  ({ type: 'a2ui', message: { version: '1.0', createSurface: { surfaceId, catalogId } } }) as const;
const remove = (surfaceId: string) =>
  ({ type: 'a2ui', message: { version: '1.0', deleteSurface: { surfaceId } } }) as const;

const recorded: ChatStreamEvent[] = [
  { type: 'text-delta', text: 'Let me ' },
  { type: 'text-delta', text: 'look.' },
  { type: 'text-done' },
  { type: 'tool-status', text: 'Fetching your leads…' },
  create('leads-1'),
  { type: 'text-delta', text: 'Newest first.\n\nAnything else?' },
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

test('puts text and cards in the order they arrive', () => {
  const start: Item[] = [{ type: 'text', role: 'user', text: 'My leads' }];
  expect(recorded.reduce(addEvent, start)).toEqual([
    { type: 'text', role: 'user', text: 'My leads' },
    { type: 'text', role: 'agent', text: 'Let me look.', open: false },
    { type: 'card', surfaceId: 'leads-1' },
    { type: 'text', role: 'agent', text: 'Newest first.\n\nAnything else?', open: false },
  ]);
});

test('locks submitted cards and removes deleted ones, live and from history', () => {
  const parts = [
    create('lead-1'),
    create('lead-2'),
    { type: 'surface-done', surfaceId: 'lead-1' } as const,
    remove('lead-2'),
  ];
  const expected = [{ type: 'card', surfaceId: 'lead-1', done: true }];
  expect(parts.reduce<Item[]>(addEvent, [])).toEqual(expected);
  expect(fromHistory([{ id: 1, role: 'agent', parts }])).toEqual(expected);
});
