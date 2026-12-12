import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import type { ChatStreamEvent } from '@fieldmate/shared';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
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

async function chat(conversationId: number, text: string) {
  const res = await call(amina, 'post', `/chat/${conversationId}/messages`, { kind: 'text', text });
  return res.text
    .split('\n\n')
    .filter(Boolean)
    .map((event) => JSON.parse(event.replace('data: ', '')) as ChatStreamEvent);
}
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
    { type: 'text-delta', text: 'Hello ' },
    { type: 'text-delta', text: 'Amina' },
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
  expect(history.body.map((message: { text: string }) => message.text)).toEqual([
    'Register Wanjiku',
    'Done',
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
