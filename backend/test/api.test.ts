import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import type { Server } from 'node:http';

// Needs a throwaway database that already has Thali's tables and `npm run db:migrate`.
// Refuses anything that is not local, so it can never write to the shared one.
const url = process.env.TEST_DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  throw new Error('Set TEST_DATABASE_URL to a local throwaway database');
}
Object.assign(process.env, {
  DATABASE_URL: url, NODE_ENV: 'test',
  JWT_SECRET: 'test-secret-test-secret-test-secret', GOOGLE_CLIENT_ID: 'test',
});

/* eslint-disable @typescript-eslint/no-require-imports */
const app = require('../src/app').default;
const { prisma } = require('../src/db/client');
const { signToken } = require('../src/services/auth.service');
const jwt = require('jsonwebtoken');

let server: Server;
let base: string;
const users: string[] = [];

async function newUser() {
  const u = await prisma.user.create({ data: { email: `${uuid()}@example.com` } });
  users.push(u.id);
  return { id: u.id as string, token: signToken(u.id, 0) as string };
}
const post = (token: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: JSON.stringify(body),
  });
async function push(token: string, changes: object, since = 0) {
  const res = await post(token, { since, changes });
  assert.equal(res.status, 200, await res.clone().text());
  return res.json() as Promise<any>;
}
const iso = (offset = 0) => new Date(Date.now() + offset).toISOString();
const stamp = (offset = 0) => ({ createdAt: iso(offset), updatedAt: iso(offset), deletedAt: null });
const note = (over = {}) => ({
  id: uuid(), ...stamp(), type: 'normal', title: 'T', content: 'C', date: '2026-12-17', targets: null, ...over,
});
const source = (over = {}) => ({ id: uuid(), ...stamp(), kind: 'account', name: 'Bank', archived: false, creditLimit: null, billingDay: null, renewalDay: null, ...over });
const tx = (noteId: string, sourceId: string, over = {}) => ({
  id: uuid(), ...stamp(), noteId, sourceId, cardId: null, intoId: null, person: null, fromNoteId: null, date: '2026-12-17', amount: 9000.55, description: 'Rent', type: 'expense', ...over,
});

before(async () => {
  server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
  server.close();
});

test('saves every table and returns exactly what was sent', async () => {
  const { id, token } = await newUser();
  const n = note({ type: 'calorie', targets: { cal: 2200, protein: 160, carbs: 220, fat: 65 }, title: 'ünï ₹' });
  const bank = source(); const card = source({ kind: 'card', name: 'HDFC', creditLimit: 50000.5, billingDay: 31, renewalDay: 5 });
  const supplement = {
    id: uuid(), ...stamp(), name: 'Whey', dose: '30 g', startDate: '2026-12-01', endDate: null,
    nutrition: { cal: 120, protein: 24, carbs: 3, fat: 1.5 },
  };
  const habit = { id: uuid(), ...stamp(), name: 'Workout', description: '30 min', category: 'fitness', startDate: '2026-12-15', link: null };
  const sent = {
    notes: [n],
    nutrition_profiles: [{
      id, ...stamp(), sex: 'female', age: 30, heightCm: 165.5, weightKg: 62.25, targetWeightKg: 58,
      activityLevel: 1.375, trainingDays: 3, goal: 'cut', calTarget: 1500, proteinTarget: 99, carbTarget: 175, fatTarget: 45,
    }],
    money_sources: [bank, card],
    supplements: [supplement, { ...supplement, id: uuid(), nutrition: null, endDate: '2026-12-20' }],
    supplement_logs: [{ id: uuid(), ...stamp(), supplementId: supplement.id, date: '2026-12-17', dose: '30 g', nutrition: supplement.nutrition }],
    weight_logs: [{ id: uuid(), ...stamp(), date: '2026-12-17', weightKg: 62.25 }],
    day_marks: [{ id: uuid(), ...stamp(), tracker: 'calorie', date: '2026-12-16', answer: 'none' }, { id: uuid(), ...stamp(), tracker: 'money', date: '2026-12-16', answer: 'forgot' }],
    food_entries: [{
      id: uuid(), ...stamp(), noteId: n.id, text: '3 eggs', foodName: 'Egg', grams: 150,
      per100: { cal: 155, protein: 12.6, carbs: 1.1, fat: 10.6 },
      calories: 232.5, protein: 18.9, carbs: 1.65, fat: 15.9, status: 'ok',
    }],
    transactions: [tx(n.id, bank.id), tx(n.id, bank.id, { type: 'card_payment', cardId: card.id }), tx(n.id, bank.id, { type: 'income', intoId: card.id }), tx(n.id, bank.id, { type: 'lent', person: 'राहुल', fromNoteId: n.id })],
    habits: [habit, { ...habit, id: uuid(), name: 'Weigh in', link: 'weight' }],
    habit_goals: [{ id: uuid(), ...stamp(), habitId: habit.id, weekStart: '2026-12-14', target: 5, weekdays: 0 }, { id: uuid(), ...stamp(), habitId: habit.id, weekStart: '2026-12-21', target: 3, weekdays: 0b10101 }],
    habit_states: [{ id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-18', status: 'paused' }],
    habit_logs: [{ id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-15', status: 'done' }, { id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-16', status: 'rest' }],
  };
  await push(token, sent);
  const pulled = await push(token, {});
  for (const [table, rows] of Object.entries(sent)) {
    const byId = (a: any, b: any) => a.id.localeCompare(b.id);
    assert.deepEqual([...pulled.rows[table]].sort(byId), [...rows].sort(byId), table);
  }
  assert.deepEqual((await push(token, {}, pulled.cursor)).rows, {});
});

test('a habit keeps one row per day and week, and refuses a week that does not start on Monday', async () => {
  const { token } = await newUser();
  const habit = { id: uuid(), ...stamp(), name: 'Read', description: '', category: 'learning', startDate: '2026-12-21', link: null };
  await push(token, { habits: [habit] });
  const log = { id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-21', status: 'done' };
  await push(token, { habit_logs: [log] });
  const twice = await post(token, { since: 0, changes: { habit_logs: [{ ...log, id: uuid() }] } });
  assert.equal(twice.status, 422);
  const tuesday = await post(token, { since: 0, changes: { habit_goals: [{ id: uuid(), ...stamp(), habitId: habit.id, weekStart: '2026-12-22', target: 3, weekdays: 0 }] } });
  assert.equal(tuesday.status, 422);
});

test('users cannot read, overwrite or attach to each other\'s rows', async () => {
  const a = await newUser(); const b = await newUser();
  const n = note(); const bank = source();
  await push(a.token, { notes: [n], money_sources: [bank] });

  assert.deepEqual((await push(b.token, {})).rows, {});
  await push(b.token, { notes: [{ ...n, title: 'hacked', updatedAt: iso(1000) }] });
  assert.equal((await push(a.token, {})).rows.notes[0].title, 'T');

  const c = await newUser();
  const res = await post(c.token, { since: 0, changes: { transactions: [tx(n.id, bank.id)] } });
  assert.equal(res.status, 422);
});

test('last write wins, and the loser is handed the winning row', async () => {
  const { token } = await newUser();
  const n = note({ updatedAt: iso(-60_000) });
  await push(token, { notes: [n] });
  const first = await push(token, { notes: [{ ...n, title: 'newer', updatedAt: iso(-30_000) }] });
  const stale = await push(token, { notes: [{ ...n, title: 'stale', updatedAt: iso(-45_000) }] }, first.cursor);
  assert.equal(stale.rows.notes[0].title, 'newer');
});

test('a clock running ahead cannot block later edits', async () => {
  const { token } = await newUser();
  const n = note({ updatedAt: iso(3_600_000) });
  const { rows } = await push(token, { notes: [n] });
  assert.ok(rows.notes[0].updatedAt <= iso(1000));
  const next = await push(token, { notes: [{ ...n, title: 'later', updatedAt: iso(1000) }] });
  assert.equal(next.rows.notes[0].title, 'later');
});

test('resending a batch is harmless and deletions reach other devices', async () => {
  const { token } = await newUser();
  const n = note();
  const one = await push(token, { notes: [n, n] });
  await push(token, { notes: [n] });
  assert.equal((await push(token, {})).rows.notes.length, 1);
  await push(token, { notes: [{ ...n, updatedAt: iso(5), deletedAt: iso(5) }] });
  assert.ok((await push(token, {}, one.cursor)).rows.notes[0].deletedAt);
});

test('concurrent devices never skip a row', async () => {
  const { token } = await newUser();
  const seen = new Set<string>(); let cursor = 0;
  const sent = Array.from({ length: 30 }, () => note());
  const pull = async () => {
    const r = await push(token, {}, cursor);
    cursor = r.cursor; (r.rows.notes ?? []).forEach((x: any) => seen.add(x.id));
  };
  await Promise.all(sent.flatMap(n => [push(token, { notes: [n] }), pull()]).slice(0, 60));
  await pull();
  assert.equal(seen.size, 30);
});

test('a large first pull arrives complete, in pages', async () => {
  const { token } = await newUser();
  for (let i = 0; i < 12; i++) {
    await push(token, { weight_logs: Array.from({ length: 200 }, () =>
      ({ id: uuid(), ...stamp(), date: '2026-12-17', weightKg: 60 })) }, 1e12);
  }
  const ids = new Set<string>(); let cursor = 0, pages = 0, more = true;
  while (more) {
    const r = await push(token, {}, cursor);
    (r.rows.weight_logs ?? []).forEach((x: any) => ids.add(x.id));
    ({ cursor, more } = r); pages++;
  }
  assert.equal(ids.size, 2400);
  assert.ok(pages >= 2);
});

test('rejects bad data without saving any of the batch', async () => {
  const { token } = await newUser();
  const good = note(); const bank = source();
  const bad = [
    { notes: [good], transactions: [tx(uuid(), bank.id)] },                                   // no such note
    { notes: [good, note({ type: 'other' })] },
    { notes: [good], money_sources: [bank], transactions: [tx(good.id, bank.id, { amount: -1 })] },
    { notes: [good], money_sources: [bank], transactions: [tx(good.id, bank.id, { type: 'card_payment' })] }, // no card
    { notes: [good], money_sources: [source({ name: '4111 1111 1111 1111' })] },
    { users: [] },
  ];
  for (const changes of bad) {
    const res = await post(token, { since: 0, changes });
    assert.equal(res.status, 422, JSON.stringify(changes).slice(0, 80));
  }
  assert.deepEqual((await push(token, {})).rows, {});
});

test('sessions: missing, foreign, revoked and CSRF-less requests are refused', async () => {
  const { id, token } = await newUser();
  const body = { since: 0, changes: {} };
  assert.equal((await post('', body)).status, 401);
  // A token Thali issued: same secret and user, no audience.
  assert.equal((await post(jwt.sign({ sub: id, tv: 0 }, process.env.JWT_SECRET), body)).status, 401);
  const cookie = `notepad_token=${token}; notepad_csrf=abc`;
  assert.equal((await post('', body, { Cookie: cookie })).status, 403);
  assert.equal((await post('', body, { Cookie: cookie, 'X-CSRF-Token': 'abc' })).status, 200);
  // Reads need no CSRF token.
  assert.equal((await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).status, 200);
  await prisma.user.update({ where: { id }, data: { tokenVersion: 1 } });
  assert.equal((await post(token, body)).status, 401);
});

test('a forged Google credential is refused', async () => {
  const res = await fetch(`${base}/api/auth/google`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: 'a.b.c' }),
  });
  assert.equal(res.status, 401);
});
