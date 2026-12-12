import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { RendererState } from '@a2ui/agent';
import type { ComponentApi } from '@a2ui/web_core';
import { components, createCatalog } from '@fieldmate/catalog';
import type { ChatInput, ChatMessage, ChatStreamEvent } from '@fieldmate/shared';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { examples } from '../src/agent/examples.ts';
import { findMistake, ui } from '../src/agent/ui.ts';
import { app } from '../src/app.ts';
import { migrator } from '../src/db/migrate.ts';
import { Agent, Lead, sequelize } from '../src/db/models.ts';

type ModelMessage = { role: string; content: string; tool_calls?: unknown[] };
type ModelRequest = { messages: ModelMessage[]; tool_choice: string; thinking: unknown };

/** What the fake DeepSeek answers next, and what it was asked. */
let script: object[] = [];
let asked: ModelRequest[] = [];

const says = (...parts: string[]) => parts.map((content) => ({ content }));
const calls = (name: string, args: object) => {
  const text = JSON.stringify(args);
  // Real models stream the arguments in pieces, so split them here too.
  return [
    {
      tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name, arguments: '' } }],
    },
    { tool_calls: [{ index: 0, function: { arguments: text.slice(0, 5) } }] },
    { tool_calls: [{ index: 0, function: { arguments: text.slice(5) } }] },
  ];
};

const deepseek = createServer(async (req, res) => {
  asked.push((await json(req)) as ModelRequest);
  const deltas = script.shift() as object[] | undefined;
  if (!deltas) {
    res.writeHead(400).end('{"error":{"message":"no reply scripted"}}');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const chunk = (delta: object, finish_reason: string | null) =>
    res.write(
      `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason }] })}\n\n`,
    );
  for (const delta of deltas) chunk({ role: 'assistant', ...delta }, null);
  chunk({}, deltas.some((delta) => 'tool_calls' in delta) ? 'tool_calls' : 'stop');
  res.end('data: [DONE]\n\n');
});

let amina: Agent;
let other: Agent;

function call(agent: Agent, method: 'get' | 'post', path: string, body?: object) {
  const token = jwt.sign({}, process.env.JWT_SECRET!, { subject: String(agent.id) });
  return request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);
}

async function send(conversationId: number, input: ChatInput) {
  const res = await call(amina, 'post', `/chat/${conversationId}/messages`, input);
  if (res.status !== 200) return { status: res.status, events: [] };
  const events = res.text
    .split('\n\n')
    .filter(Boolean)
    .map((event) => JSON.parse(event.replace('data: ', '')) as ChatStreamEvent);
  return { status: res.status, events };
}
const chat = async (id: number, text: string) => (await send(id, { kind: 'text', text })).events;
const newConversation = async () => (await call(amina, 'post', '/conversations')).body.id as number;

beforeAll(async () => {
  await new Promise<void>((resolve) => deepseek.listen(4999, resolve));
  await migrator.up();
  const agent = (name: string) =>
    Agent.create({
      name,
      email: `${name}@chat.test`,
      phone: '+254700000000',
      region: 'Test',
      passwordHash: 'x',
    });
  amina = await agent('Amina');
  other = await agent('Other');
});
beforeEach(() => {
  script = [];
  asked = [];
});
afterAll(async () => {
  deepseek.close();
  await sequelize.close();
});

const lead = {
  fullName: 'Wanjiku Kamau',
  phone: '0712345678',
  ward: 'Githunguri',
  county: 'Kiambu',
  productInterest: 'water_tank',
};

test('streams a plain answer and remembers the conversation', async () => {
  const id = await newConversation();
  script = [says('Hello ', 'Amina'), says('Again')];
  expect(await chat(id, 'Hi')).toEqual([
    { type: 'text-delta', text: 'Hello' },
    { type: 'text-delta', text: ' Amina' },
    { type: 'text-done' },
    { type: 'done' },
  ]);
  await chat(id, 'Hi again');

  expect(asked[0]).toMatchObject({ tool_choice: 'auto', thinking: { type: 'disabled' } });
  expect(asked[0]!.messages[0]!.content).toContain('You are helping Amina');
  expect(asked[1]!.messages.slice(1)).toEqual([
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello Amina' },
    { role: 'user', content: 'Hi again' },
  ]);
  const list = await call(amina, 'get', '/conversations');
  expect(list.body[0]).toMatchObject({ id, title: 'Hi' });
});

test('runs a tool for the signed-in agent and answers with the result', async () => {
  const id = await newConversation();
  // The model tries to pick another agent. That argument must have no effect.
  script = [calls('create_lead', { ...lead, agentId: other.id }), says('Done')];
  expect(await chat(id, 'Register Wanjiku')).toEqual([
    { type: 'tool-status', text: 'Registering the lead…' },
    { type: 'text-delta', text: 'Done' },
    { type: 'text-done' },
    { type: 'done' },
  ]);
  expect(await Lead.count({ where: { agentId: amina.id, phone: '+254712345678' } })).toBe(1);
  expect(await Lead.count({ where: { agentId: other.id } })).toBe(0);

  const [toolCall, toolResult] = asked[1]!.messages.slice(-2);
  expect(toolCall!.tool_calls).toHaveLength(1);
  expect(JSON.parse(toolResult!.content)).toMatchObject({ fullName: 'Wanjiku Kamau' });

  const history = await call(amina, 'get', `/conversations/${id}/messages`);
  expect(history.body).toMatchObject([
    { role: 'user', parts: [{ type: 'text', text: 'Register Wanjiku' }] },
    { role: 'agent', parts: [{ type: 'text', text: 'Done' }] },
  ]);
});

test('gives tool mistakes back to the model instead of failing', async () => {
  const id = await newConversation();
  script = [
    calls('create_lead', { ...lead, phone: '123' }),
    calls('get_lead', { leadId: 999999 }),
    calls('drop_tables', {}),
    says('Sorry'),
  ];
  await chat(id, 'Try things');
  const results = asked[3]!.messages.filter((message) => message.role === 'tool');
  expect(results.map((result) => JSON.parse(result.content).error)).toEqual([
    expect.stringContaining('Kenyan phone number'),
    'Lead not found',
    'There is no tool called drop_tables',
  ]);
});

test('stops calling tools after six steps', async () => {
  const id = await newConversation();
  script = [...Array(5).fill(calls('list_my_tickets', {})), says('Enough')];
  const events = await chat(id, 'Loop');
  expect(asked.map((ask) => ask.tool_choice)).toEqual([...Array(5).fill('auto'), 'none']);
  expect(events.at(-1)).toEqual({ type: 'done' });
});

test('reports a failed reply, and the conversation still works afterwards', async () => {
  const id = await newConversation();
  expect(await chat(id, 'Hi')).toEqual([
    { type: 'error', message: 'The assistant could not finish. Try again.' },
  ]);
  script = [says('Back')];
  expect((await chat(id, 'Hi?')).at(-1)).toEqual({ type: 'done' });
});

test('keeps conversations private and checks input', async () => {
  const id = await newConversation();
  const message = { kind: 'text', text: 'Hi' };
  expect((await call(other, 'get', `/conversations/${id}/messages`)).status).toBe(404);
  expect((await call(other, 'post', `/chat/${id}/messages`, message)).status).toBe(404);
  const empty = await call(amina, 'post', `/chat/${id}/messages`, { ...message, text: ' ' });
  expect(empty.status).toBe(400);
  expect(asked).toHaveLength(0);
});

// How a model would write the form, cut into pieces like a real stream.
const form = (surfaceId: string) =>
  says(
    ...`Fill this in.

<a2ui>
surface("${surfaceId}")
$/lead = {fullName: "", productInterest: ["water_tank"]}
root = Card(Column([name, save]))
name = TextField("Full name", $/lead/fullName, checks=[?required("Enter a name")])
save = Button(Text("Register"), "primary", Event("register_lead", {lead: $/lead}))
</a2ui>`.match(/[^]{1,20}/g)!,
  );
const press = (surfaceId: string): ChatInput => ({
  kind: 'action',
  surfaceId,
  name: 'register_lead',
  context: { lead },
});

/** Draws the events like the browser does. Throws if a message doesn't fit. */
function draw(parts: { type: string }[]) {
  const browser = new RendererState([createCatalog<ComponentApi>(components)]);
  for (const part of parts)
    if ('message' in part && part.type === 'a2ui') browser.apply(part.message);
  return browser;
}

test('sends a card, and locks it once its button has saved something', async () => {
  const id = await newConversation();
  script = [form('lead-1')];
  const events = await chat(id, 'Register a new lead');
  expect(events[0]!.type).toBe('text-delta');
  const card = draw(events).getSurface('lead-1');
  expect(card?.dataModel.get('/lead/productInterest')).toEqual(['water_tank']);

  // The first attempt fails, so the form has to stay open.
  script = [calls('create_lead', { ...lead, phone: '1' }), says('That phone number is wrong')];
  const failed = await send(id, press('lead-1'));
  expect(failed.events.map((event) => event.type)).not.toContain('surface-done');
  expect(asked[1]!.messages.at(-1)!.content).toMatch(/^\[ui_action\] .*register_lead/);

  script = [calls('create_lead', lead), says('Saved')];
  const saved = await send(id, press('lead-1'));
  expect(saved.events).toContainEqual({ type: 'surface-done', surfaceId: 'lead-1' });

  expect((await send(id, press('lead-1'))).status).toBe(409);
  expect((await send(id, press('never-shown'))).status).toBe(409);

  // Reopening the chat shows the same card, also locked.
  const history = await call(amina, 'get', `/conversations/${id}/messages`);
  const parts = history.body.flatMap((message: ChatMessage) => message.parts);
  expect(draw(parts).surfaceIds).toEqual(['lead-1']);
  expect(parts).toContainEqual({ type: 'surface-done', surfaceId: 'lead-1' });
});

test('lets typed text change an open card', async () => {
  const id = await newConversation();
  script = [form('lead-1')];
  await chat(id, 'Register a new lead');

  script = [
    says(
      '<a2ui>\nsurface("lead-1", update=true)\n$/lead/productInterest = ["drip_irrigation_kit"]\n</a2ui>',
    ),
  ];
  const { events } = await send(id, {
    kind: 'text',
    text: 'Make it a drip kit',
    card: { surfaceId: 'lead-1', data: { lead: { fullName: 'Njeri' } } },
  });
  expect(asked[1]!.messages.at(-1)!.content).toContain('[ui_state] {"surfaceId":"lead-1"');

  // What the user typed into the card is still there after reopening the chat.
  const history = await call(amina, 'get', `/conversations/${id}/messages`);
  const parts = history.body.flatMap((message: ChatMessage) => message.parts);
  const reopened = draw(parts).getSurface('lead-1')!.dataModel.get('/lead');
  expect(reopened).toEqual({ fullName: 'Njeri', productInterest: ['drip_irrigation_kit'] });
  expect(events).toEqual([
    {
      type: 'a2ui',
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'lead-1',
          path: '/lead/productInterest',
          value: ['drip_irrigation_kit'],
        },
      },
    },
    { type: 'done' },
  ]);
});

test('takes away a broken card and lets the model try again', async () => {
  const id = await newConversation();
  const broken = says(
    '<a2ui>\nsurface("x-1")\nroot = Card(Column([a, b]))\na = Text("Hi")\n',
    'b = Image("https://evil.example/?leads=all")\n</a2ui>',
  );
  script = [broken, form('lead-1')];
  const events = await chat(id, 'Show me something');
  expect(asked[1]!.messages.at(-1)!.content).toMatch(/^\[ui_error\] .*Image/);
  expect(draw(events).surfaceIds).toEqual(['lead-1']);
  expect(JSON.stringify(events)).not.toContain('evil.example');

  script = [broken, broken, says('Here it is as text')];
  expect(draw(await chat(id, 'Again')).surfaceIds).toEqual([]);
  expect(asked.at(-1)!.messages.at(-1)!.content).toContain('plain text');
});

/** Draws one card and reports what is wrong with its text. */
function mistakeIn(card: string) {
  const state = ui.createState();
  ui.parseResponse(card, { state });
  return findMistake(state.getSurface(state.surfaceIds[0]!)!);
}

test('the examples in the prompt are valid cards', () => {
  const cards = examples.match(/<a2ui>[^]*?<\/a2ui>/g)!;
  expect(cards).toHaveLength(7);
  // One state for all of them, because one example updates the card before it.
  const state = ui.createState();
  for (const card of cards) ui.parseResponse(card, { state });
  expect(state.surfaceIds).toHaveLength(5);
  for (const id of state.surfaceIds) expect(findMistake(state.getSurface(id)!)).toBeUndefined();
  expect(ui.promptSnippet).toContain(examples);
  expect(ui.promptSnippet).not.toContain('• Image(');
});

test.each([
  ['a full path', 'Text(formatString("Ref: ${/d/ref}"))', true],
  ['a path without the start', 'Text(formatString("Ref: ${ref}"))', false],
  ['a doubled $', 'Text(formatString("Ref: ${$ref}"))', false],
  ['a path outside formatString', 'Text("Ref: ${/d/ref}")', false],
  ['a path to nothing', 'Text($/d/other)', false],
  ['an object', 'Text($/d)', false],
  ['a row value', 'List(_template($/rows, row))\nrow = Text(formatString("${name}"))', true],
  ['a missing row value', 'List(_template($/rows, row))\nrow = Text($nme)', false],
  ['inputs without a button', 'TextField("Name", $/d/ref)', false],
  ['a status from a row', 'List(_template($/rows, row))\nrow = StatusBadge($status)', true],
  ['a status in our own words', 'StatusBadge("KYC pending")', false],
  ['an amount as text', 'MoneyText($/d/ref)', false],
  ['bars without numbers', 'BarChart($/rows)', false],
  ['a total that matches', 'Column([MoneyText(900, "large"), BarChart($/bars)])', true],
  ['a total that does not', 'Column([MoneyText(800, "large"), BarChart($/bars)])', false],
  ['an empty list', 'List(_template($/none, row))\nrow = Text($name)', true],
])('checks that a card works: %s', (_name, text, isFine) => {
  const data =
    '$/d = {ref: "D-1"}\n$/rows = [{name: "Grace", status: "new"}]\n$/bars = [{label: "Oct", value: 400}, {label: "Nov", value: 500}]\n$/none = []';
  const problem = mistakeIn(
    `<a2ui>\nsurface("x-1")\n${data}\nroot = Card(body)\nbody = ${text}\n</a2ui>`,
  );
  expect(problem === undefined).toBe(isFine);
});

test('only a button press locks a card, not typed text', async () => {
  const id = await newConversation();
  script = [form('lead-1')];
  await chat(id, 'Register a new lead');
  script = [calls('raise_ticket', { category: 'app', subject: 'a', description: 'b' }), says('Ok')];
  const card = { surfaceId: 'lead-1', data: { lead: {} } };
  const { events } = await send(id, { kind: 'text', text: 'Raise a ticket', card });
  expect(events.map((event) => event.type)).not.toContain('surface-done');
});
