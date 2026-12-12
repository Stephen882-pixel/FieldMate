import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { app } from '../src/app.ts';
import { migrator } from '../src/db/migrate.ts';
import { Agent, Commission, Lead, Payment, sequelize } from '../src/db/models.ts';

let amina: string;
let brian: string;

const newLead = {
  fullName: 'Wanjiku Kamau',
  phone: '0712 345 678',
  ward: 'Githunguri',
  county: 'Kiambu',
  productInterest: 'water_tank',
};

function call(token: string, method: 'get' | 'post', path: string, body?: object) {
  return request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);
}

async function signUp(name: string) {
  const email = `${name}@fieldmate.test`;
  const agent = await Agent.create({
    name,
    email,
    phone: '+254700000000',
    region: 'Test',
    passwordHash: await bcrypt.hash('secret', 4),
  });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'secret' });
  return { agentId: agent.id, token: res.body.token as string };
}

/** Creates a customer with one sale and its commission. */
async function addSale(agentId: number, earnedAt: string, amount: number, status = 'pending') {
  const lead = await Lead.create({
    ...newLead,
    productInterest: 'water_tank',
    agentId,
    status: 'customer',
  });
  const paidAt = new Date(earnedAt);
  const payment = await Payment.create({ leadId: lead.id, amount: 1000, method: 'M-Pesa', paidAt });
  await Commission.create({
    agentId,
    paymentId: payment.id,
    amount,
    status: status as 'pending' | 'paid',
    earnedAt: paidAt,
  });
  return payment;
}

beforeAll(async () => {
  await migrator.up();
  const aminaAccount = await signUp('amina');
  amina = aminaAccount.token;
  brian = (await signUp('brian')).token;

  // 21:30 UTC on 31 October is already 1 November in Nairobi.
  await addSale(aminaAccount.agentId, '2026-10-31T21:30:00Z', 100, 'paid');
  await addSale(aminaAccount.agentId, '2026-11-07T09:00:00Z', 200);
  await addSale(aminaAccount.agentId, '2026-11-08T09:00:00Z', 400);
});

afterAll(() => sequelize.close());

test('rejects bad logins and missing or forged tokens', async () => {
  const login = { email: 'amina@fieldmate.test', password: 'wrong' };
  expect((await request(app).post('/api/auth/login').send(login)).status).toBe(401);
  expect((await request(app).get('/api/home')).status).toBe(401);
  expect((await call('forged', 'get', '/home')).status).toBe(401);
});

test('registers a lead and normalises the phone number', async () => {
  const created = await call(amina, 'post', '/leads', newLead);
  expect(created.status).toBe(201);
  expect(created.body).toMatchObject({ phone: '+254712345678', status: 'new' });

  const found = await call(amina, 'get', '/leads?search=githung');
  expect(found.body).toMatchObject({ total: 1, items: [{ id: created.body.id }] });
});

test('explains which fields are invalid', async () => {
  const res = await call(amina, 'post', '/leads', { ...newLead, phone: '123', ward: ' ' });
  expect(res.status).toBe(400);
  expect(Object.keys(res.body.fields).sort()).toEqual(['phone', 'ward']);
});

test('does KYC once, only with the agent’s own photos', async () => {
  const lead = (await call(amina, 'post', '/leads', newLead)).body;
  const upload = (token: string, contentType: string) =>
    call(token, 'post', '/uploads').attach('file', Buffer.from('x'), {
      filename: 'id',
      contentType,
    });

  expect((await upload(amina, 'text/html')).status).toBe(400);
  const front = (await upload(amina, 'image/jpeg')).body.id;
  const back = (await upload(amina, 'image/jpeg')).body.id;
  const foreign = (await upload(brian, 'image/jpeg')).body.id;

  const kyc = {
    idType: 'national_id',
    idNumber: '23456789',
    dateOfBirth: '1990-04-12',
    idFrontFileId: front,
    idBackFileId: back,
    consent: true,
  };
  const submit = (body: object) => call(amina, 'post', `/leads/${lead.id}/kyc`, body);

  expect((await submit({ ...kyc, consent: false })).status).toBe(400);
  expect((await submit({ ...kyc, idBackFileId: foreign })).status).toBe(400);

  const done = await submit(kyc);
  expect(done.status).toBe(201);
  expect(done.body).toMatchObject({ status: 'kyc_done', kyc: { status: 'submitted' } });
  expect(JSON.stringify(done.body)).not.toContain('23456789');

  expect((await submit(kyc)).status).toBe(409);
});

test('groups commissions by Nairobi days, keeping empty buckets', async () => {
  const weeks = await call(amina, 'get', '/commissions?from=2026-11-01&to=2026-11-30&groupBy=week');
  expect(weeks.body).toMatchObject({
    total: 700,
    pending: 600,
    buckets: [
      { start: '2026-11-01', end: '2026-11-07', total: 300, pending: 200 },
      { start: '2026-11-08', end: '2026-11-14', total: 400 },
      { start: '2026-11-15', end: '2026-11-21', total: 0 },
      { start: '2026-11-22', end: '2026-11-28', total: 0 },
      { start: '2026-11-29', end: '2026-11-30', total: 0 },
    ],
  });

  // Calendar months, trimmed to the requested range.
  const months = await call(
    amina,
    'get',
    '/commissions?from=2026-10-15&to=2026-11-07&groupBy=month',
  );
  expect(months.body.buckets).toEqual([
    { start: '2026-10-15', end: '2026-10-31', total: 0, pending: 0 },
    { start: '2026-11-01', end: '2026-11-07', total: 300, pending: 200 },
  ]);

  const detail = await call(amina, 'get', '/commissions/detail?from=2026-11-01&to=2026-11-07');
  expect(detail.body.map((sale: { commission: number }) => sale.commission)).toEqual([200, 100]);

  const reversed = await call(amina, 'get', '/commissions?from=2026-11-30&to=2026-11-01');
  expect(reversed.status).toBe(400);
});

test('raises tickets and disputes', async () => {
  const ticket = await call(amina, 'post', '/tickets', {
    category: 'app',
    subject: 'Slow',
    description: 'It is slow',
  });
  expect(ticket.body).toMatchObject({ reference: `T-${ticket.body.id}`, status: 'open' });

  const items = (await call(amina, 'get', '/disputes/items')).body;
  expect(items.map((item: { relatedType: string }) => item.relatedType)).toEqual([
    'sale',
    'sale',
    'sale',
    'payout',
  ]);
  for (const { relatedType, relatedId } of [items[0], items[3]]) {
    const body = { relatedType, relatedId, description: 'Wrong amount' };
    const dispute = await call(amina, 'post', '/disputes', body);
    expect(dispute.status).toBe(201);
    expect(dispute.body.reference).toBe(`D-${dispute.body.id}`);
    expect((await call(brian, 'post', '/disputes', body)).status).toBe(404);
  }
});

test('summarises the home screen', async () => {
  const { body } = await call(amina, 'get', '/home');
  expect(body.counts).toEqual({ leads: 2, customers: 3, kycPending: 0 });
  expect(body.recentActivity).toHaveLength(5);
});

test('never shows one agent another agent’s data', async () => {
  const lead = (await call(amina, 'post', '/leads', newLead)).body;
  expect((await call(brian, 'get', `/leads/${lead.id}`)).status).toBe(404);
  expect((await call(brian, 'get', '/leads')).body.total).toBe(0);
  expect((await call(brian, 'get', '/customers')).body.total).toBe(0);
  expect((await call(brian, 'get', '/tickets')).body).toEqual([]);
  expect((await call(brian, 'get', '/disputes/items')).body).toEqual([]);
  expect((await call(brian, 'get', '/home')).body.recentActivity).toEqual([]);
});
