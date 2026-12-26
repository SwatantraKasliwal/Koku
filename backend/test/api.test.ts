import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import type { Server } from 'node:http';

// Needs a throwaway database that already has the users table and `npm run db:migrate`.
// Refuses anything that is not local, so it can never write to the shared one.
const url = process.env.TEST_DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  throw new Error('Set TEST_DATABASE_URL to a local throwaway database');
}
/* eslint-disable @typescript-eslint/no-require-imports */
const vapid = require('web-push').generateVAPIDKeys();
const CRON = 'cron-secret-cron-secret';
Object.assign(process.env, {
  DATABASE_URL: url, NODE_ENV: 'test',
  JWT_SECRET: 'test-secret-test-secret-test-secret', GOOGLE_CLIENT_ID: 'test',
  VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, CRON_SECRET: CRON,
  SMTP_USER: '', SMTP_PASS: '', EMAIL_FROM: '',
});

const app = require('../src/app').default;
const { prisma } = require('../src/db/client');
const { signToken } = require('../src/services/auth.service');
const jwt = require('jsonwebtoken');

let server: Server;
let base: string;
const users: string[] = [];

/** A user who has set up encryption, unless `withKey` is false. */
async function newUser(withKey = true) {
  const u = await prisma.user.create({ data: { email: `${uuid()}@example.com`, name: 'Asha Rao' } });
  users.push(u.id);
  if (withKey) await prisma.$executeRaw`INSERT INTO notepad.vault_keys (user_id, blob) VALUES (${u.id}::uuid, ${JSON.stringify(blob('a2V5' + u.id.slice(0, 4)))}::jsonb)`;
  return { id: u.id as string, email: u.email as string, token: signToken(u.id, 0) as string };
}
const send = (path: string, token: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function ok(res: Response | Promise<Response>) {
  const r = await res;
  assert.equal(r.status, 200, await r.clone().text());
  return r.json() as Promise<any>;
}
/** The encrypted sync, as a device calls it. */
const vsync = (token: string, rows: object[] = [], since = 0) => ok(send('/vault/sync', token, { since, rows }));
/** Saves plain rows the way the app did before encryption. */
const { sync: plainSync } = require('../src/sync/sync.service');
const seedPlain = (userId: string, changes: object) => plainSync(userId, { since: 0, changes });
/** Stands in for a row sealed on a device: the server only sees base64. */
const sealed = (over: Record<string, unknown> = {}) => ({
  t: 'notes', id: uuid(), updatedAt: iso(), deletedAt: null, data: Buffer.from(`ciphertext ${uuid()}`).toString('base64'), ...over,
});
const blob = (salt = 'c2FsdA==') => ({
  v: 1, passphrase: { salt, rounds: 600000, key: 'a2V5' }, recovery: { salt, rounds: 100000, key: 'a2V5' },
});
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

test('sealed rows are stored as sent and handed back to other devices', async () => {
  const { id, token } = await newUser();
  const rows = [sealed(), sealed({ t: 'transactions' }), sealed({ t: 'habit_logs', deletedAt: iso() })];
  const first = await vsync(token, rows);
  const pulled = await vsync(token);
  const byId = (a: any, b: any) => a.id.localeCompare(b.id);
  assert.deepEqual([...pulled.rows].sort(byId), [...rows].sort(byId));
  assert.deepEqual((await vsync(token, [], pulled.cursor)).rows, []);
  assert.ok(first.cursor > 0);
  // The database holds base64 ciphertext and nothing readable.
  const stored = await prisma.$queryRaw<{ data: string }[]>`SELECT data FROM notepad.vault WHERE user_id = ${id}::uuid`;
  assert.deepEqual(stored.map(r => r.data).sort(), rows.map(r => r.data).sort());
});

test('the key blob: set once, replaced only on purpose, refused if malformed', async () => {
  const { token } = await newUser(false);
  assert.deepEqual(await ok(send('/vault', token)), { key: null, legacy: 0 });
  assert.equal((await send('/vault/key', token, { blob: blob(), replace: true })).status, 409);   // nothing to replace
  await ok(send('/vault/key', token, { blob: blob() }));
  assert.equal((await send('/vault/key', token, { blob: blob('b3RoZXI=') })).status, 409);       // a second device racing
  assert.equal((await ok(send('/vault', token))).key.passphrase.salt, 'c2FsdA==');
  await ok(send('/vault/key', token, { blob: blob('bmV3'), replace: true }));
  assert.equal((await ok(send('/vault', token))).key.passphrase.salt, 'bmV3');
  for (const bad of [{ ...blob(), v: 2 }, { ...blob(), passphrase: { salt: 'x', rounds: 10, key: 'y' } }, { ...blob(), extra: 1 }]) {
    assert.equal((await send('/vault/key', token, { blob: bad, replace: true })).status, 422);
  }
});

test('users cannot read or overwrite each other\'s rows or keys', async () => {
  const a = await newUser(); const b = await newUser();
  const row = sealed();
  await vsync(a.token, [row]);
  assert.deepEqual((await vsync(b.token)).rows, []);
  assert.notEqual((await ok(send('/vault', b.token))).key.passphrase.salt, (await ok(send('/vault', a.token))).key.passphrase.salt);
  await vsync(b.token, [{ ...row, data: 'aGFja2Vk', updatedAt: iso(1000) }]);
  assert.equal((await vsync(a.token)).rows[0].data, row.data);
});

test('last write wins, and the loser is handed the winning row', async () => {
  const { token } = await newUser();
  const row = sealed({ updatedAt: iso(-60_000) });
  await vsync(token, [row]);
  const first = await vsync(token, [{ ...row, data: 'bmV3ZXI=', updatedAt: iso(-30_000) }]);
  const stale = await vsync(token, [{ ...row, data: 'c3RhbGU=', updatedAt: iso(-45_000) }], first.cursor);
  assert.equal(stale.rows.length, 1);
  assert.equal(stale.rows[0].data, 'bmV3ZXI=');
});

test('a clock running ahead cannot block later edits', async () => {
  const { token } = await newUser();
  const row = sealed({ updatedAt: iso(3_600_000) });
  const { rows } = await vsync(token, [row]);
  assert.ok(rows[0].updatedAt <= iso(1000));
  const next = await vsync(token, [{ ...row, data: 'bGF0ZXI=', updatedAt: iso(1000) }]);
  assert.equal(next.rows[0].data, 'bGF0ZXI=');
});

test('resending is harmless, the same id in two tables is two rows, deletions reach other devices', async () => {
  const { token } = await newUser();
  const row = sealed();
  const one = await vsync(token, [row, row]);
  await vsync(token, [row, { ...row, t: 'weight_logs' }]);
  assert.equal((await vsync(token)).rows.length, 2);
  await vsync(token, [{ ...row, updatedAt: iso(5), deletedAt: iso(5) }]);
  const later = (await vsync(token, [], one.cursor)).rows.find((r: any) => r.t === 'notes');
  assert.ok(later.deletedAt);
});

test('concurrent devices never skip a row', async () => {
  const { token } = await newUser();
  const seen = new Set<string>(); let cursor = 0;
  const sent = Array.from({ length: 30 }, () => sealed());
  const pull = async () => {
    const r = await vsync(token, [], cursor);
    cursor = r.cursor; r.rows.forEach((x: any) => seen.add(x.id));
  };
  await Promise.all(sent.flatMap(r => [vsync(token, [r]), pull()]));
  await pull();
  assert.equal(seen.size, 30);
});

test('a large first pull arrives complete, in pages', async () => {
  const { token } = await newUser();
  for (let i = 0; i < 6; i++) await vsync(token, Array.from({ length: 200 }, () => sealed({ t: 'weight_logs' })), 1e12);
  const ids = new Set<string>(); let cursor = 0, pages = 0, more = true;
  while (more) {
    const r = await vsync(token, [], cursor);
    r.rows.forEach((x: any) => ids.add(x.id));
    ({ cursor, more } = r); pages++;
  }
  assert.equal(ids.size, 1200);
  assert.ok(pages >= 3);
});

test('refuses malformed batches without saving any of them', async () => {
  const { token } = await newUser();
  const good = sealed();
  const bad = [
    { since: 0, rows: [good, sealed({ t: 'users' })] },
    { since: 0, rows: [good, sealed({ id: 'not-a-uuid' })] },
    { since: 0, rows: [good, sealed({ data: 'plain text!' })] },
    { since: 0, rows: [good, sealed({ updatedAt: 'yesterday' })] },
    { since: 0, rows: Array.from({ length: 201 }, () => sealed()) },
    { since: 0, rows: [good], changes: {} },
    { since: -1, rows: [] },
  ];
  for (const body of bad) {
    assert.equal((await send('/vault/sync', token, body)).status, 422, JSON.stringify(body).slice(0, 80));
  }
  assert.deepEqual((await vsync(token)).rows, []);
});

test('plain rows from before: pulled whole, erased only once every one has its sealed copy', async () => {
  const { id, token } = await newUser();
  const n = note({ type: 'calorie', targets: { cal: 2200, protein: 160, carbs: 220, fat: 65 }, title: 'ünï ₹' });
  const bank = source(); const card = source({ kind: 'card', name: 'HDFC', creditLimit: 50000.5, billingDay: 31, renewalDay: 5 });
  const supplement = { id: uuid(), ...stamp(), name: 'Whey', dose: '30 g', startDate: '2026-12-01', endDate: null, nutrition: { cal: 120, protein: 24, carbs: 3, fat: 1.5 } };
  const habit = { id: uuid(), ...stamp(), name: 'Workout', description: '30 min', category: 'fitness', startDate: '2026-12-15', link: null };
  const plain: Record<string, any[]> = {
    notes: [n],
    nutrition_profiles: [{
      id, ...stamp(), sex: 'female', age: 30, heightCm: 165.5, weightKg: 62.25, targetWeightKg: 58,
      activityLevel: 1.375, trainingDays: 3, goal: 'cut', calTarget: 1500, proteinTarget: 99, carbTarget: 175, fatTarget: 45,
    }],
    money_sources: [bank, card],
    supplements: [supplement],
    supplement_logs: [{ id: uuid(), ...stamp(), supplementId: supplement.id, date: '2026-12-17', dose: '30 g', nutrition: supplement.nutrition }],
    weight_logs: [{ id: uuid(), ...stamp(), date: '2026-12-17', weightKg: 62.25 }],
    day_marks: [{ id: uuid(), ...stamp(), tracker: 'calorie', date: '2026-12-16', answer: 'none' }],
    food_entries: [{
      id: uuid(), ...stamp(), noteId: n.id, text: '3 eggs', foodName: 'Egg', grams: 150,
      per100: { cal: 155, protein: 12.6, carbs: 1.1, fat: 10.6 }, calories: 232.5, protein: 18.9, carbs: 1.65, fat: 15.9, status: 'ok',
    }],
    transactions: [tx(n.id, bank.id), tx(n.id, bank.id, { type: 'card_payment', cardId: card.id }), tx(n.id, bank.id, { type: 'lent', person: 'राहुल', fromNoteId: n.id })],
    habits: [habit],
    habit_goals: [{ id: uuid(), ...stamp(), habitId: habit.id, weekStart: '2026-12-14', target: 5, weekdays: 0 }],
    habit_states: [{ id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-18', status: 'paused' }],
    habit_logs: [{ id: uuid(), ...stamp(), habitId: habit.id, date: '2026-12-15', status: 'done' }],
  };
  await seedPlain(id, plain);
  const total = Object.values(plain).reduce((s, r) => s + r.length, 0);
  assert.equal((await ok(send('/vault', token))).legacy, total);

  const pulled = await ok(send('/vault/legacy?since=0', token));
  const byId = (a: any, b: any) => a.id.localeCompare(b.id);
  for (const [table, rows] of Object.entries(plain)) assert.deepEqual([...pulled.rows[table]].sort(byId), [...rows].sort(byId), table);

  // Sealed copies of all but one: nothing is erased.
  const all = Object.entries(plain).flatMap(([t, rows]) => rows.map(r => sealed({ t, id: r.id })));
  await vsync(token, all.slice(1));
  const refused = await send('/vault/legacy/erase', token, {});
  assert.equal(refused.status, 409);
  assert.deepEqual((await refused.json()).missing, { notes: 1 });
  assert.equal((await ok(send('/vault', token))).legacy, total);

  await vsync(token, all.slice(0, 1));
  assert.equal((await ok(send('/vault/legacy/erase', token, {}))).erased, true);
  assert.equal((await ok(send('/vault', token))).legacy, 0);
  assert.equal((await vsync(token)).rows.length, total);
});

test('the plain sync is gone: old apps are told to update', async () => {
  const { token } = await newUser();
  assert.equal((await send('/sync', token, { since: 0, changes: {} })).status, 410);
});

test('sessions: missing, foreign, revoked and CSRF-less requests are refused', async () => {
  const { id, token } = await newUser();
  const body = { since: 0, rows: [] };
  assert.equal((await send('/vault/sync', '', body)).status, 401);
  // A token Thali issued: same secret and user, no audience.
  assert.equal((await send('/vault/sync', jwt.sign({ sub: id, tv: 0 }, process.env.JWT_SECRET), body)).status, 401);
  const cookie = `notepad_token=${token}; notepad_csrf=abc`;
  assert.equal((await send('/vault/sync', '', body, { Cookie: cookie })).status, 403);
  assert.equal((await send('/vault/sync', '', body, { Cookie: cookie, 'X-CSRF-Token': 'abc' })).status, 200);
  // Reads need no CSRF token.
  assert.equal((await send('/vault', '', undefined, { Cookie: cookie })).status, 200);
  await prisma.user.update({ where: { id }, data: { tokenVersion: 1 } });
  assert.equal((await send('/vault/sync', token, body)).status, 401);
});

test('a forged Google credential is refused', async () => {
  const res = await fetch(`${base}/api/auth/google`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: 'a.b.c' }),
  });
  assert.equal(res.status, 401);
});

// ─── Reminders, and abandoned accounts ───────────────────────────────────────
const { transport } = require('../src/notify/push');
const { mailer } = require('../src/notify/email');
const { runNightly, runInactivity, forgetTouches } = require('../src/notify/jobs');
const pushed: { endpoint: string; body: any }[] = [];
const mailed: { to: string; subject: string; text: string }[] = [];
const gone = new Set<string>();
transport.send = async (sub: { endpoint: string }, body: string) => {
  if (gone.has(sub.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 });
  pushed.push({ endpoint: sub.endpoint, body: JSON.parse(body) });
};
mailer.enabled = true;
mailer.send = async (m: { to: string; subject: string; text: string }) => { mailed.push(m); return true; };

const endpoint = () => `https://push.example.com/${uuid()}`;
const subscription = (ep = endpoint()) => ({ endpoint: ep, keys: { p256dh: 'BPk', auth: 'au' } });
const subscribe = (token: string, tz: string, sub = subscription()) => send('/push/subscribe', token, { subscription: sub, tz });
const DAY = 86_400_000;

test('a device without encryption set up, or whose account is gone, cannot sync', async () => {
  const { token } = await newUser(false);
  const res = await send('/vault/sync', token, { since: 0, rows: [sealed()] });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).erased, true);
});

test('reminders: subscribe with a real time zone, unsubscribe only your own device', async () => {
  const a = await newUser(); const b = await newUser();
  assert.equal((await ok(send('/push/key', ''))).key, vapid.publicKey);
  assert.equal((await subscribe(a.token, 'Mars/Olympus')).status, 422);
  assert.equal((await send('/push/subscribe', a.token, { subscription: subscription('http://insecure.example.com/x'), tz: 'Asia/Kolkata' })).status, 422);
  const sub = subscription();
  await ok(subscribe(a.token, 'Asia/Kolkata', sub));
  await ok(send('/push/unsubscribe', b.token, { endpoint: sub.endpoint }));
  const kept = await prisma.$queryRaw`SELECT tz FROM notepad.push_subscriptions WHERE endpoint = ${sub.endpoint}`;
  assert.deepEqual(kept, [{ tz: 'Asia/Kolkata' }]);
  await ok(send('/push/unsubscribe', a.token, { endpoint: sub.endpoint }));
  assert.deepEqual(await prisma.$queryRaw`SELECT 1 FROM notepad.push_subscriptions WHERE endpoint = ${sub.endpoint}`, []);
});

test('the reminder goes at 22:30 on each device\'s own clock, once a night, and forgets dead devices', async () => {
  const { token } = await newUser();
  const india = subscription(), ny = subscription(), dead = subscription();
  await ok(subscribe(token, 'Asia/Kolkata', india));
  await ok(subscribe(token, 'America/New_York', ny));
  await ok(subscribe(token, 'Asia/Kolkata', dead));
  gone.add(dead.endpoint);
  const ours = (from: number) => pushed.slice(from).filter(p => [india, ny, dead].some(s => s.endpoint === p.endpoint)).map(p => p.endpoint);

  let from = pushed.length;
  await runNightly(new Date('2026-12-22T16:55:00Z'));               // 22:25 in India: not yet
  assert.deepEqual(ours(from), []);
  await runNightly(new Date('2026-12-22T17:01:00Z'));               // 22:31 in India, noon in New York
  assert.deepEqual(ours(from), [india.endpoint]);
  const nightly = pushed.find(p => p.endpoint === india.endpoint)!.body;
  assert.equal(nightly.type, 'nightly');
  assert.equal(typeof nightly.quote, 'string');
  assert.deepEqual(await prisma.$queryRaw`SELECT 1 FROM notepad.push_subscriptions WHERE endpoint = ${dead.endpoint}`, []);

  from = pushed.length;
  await runNightly(new Date('2026-12-22T18:00:00Z'));               // later the same night: not again
  assert.deepEqual(ours(from), []);
  await runNightly(new Date('2026-12-23T03:35:00Z'));               // 22:35 in New York; 09:05 next day in India
  assert.deepEqual(ours(from), [ny.endpoint]);
  from = pushed.length;
  await runNightly(new Date('2026-12-23T17:10:00Z'));               // the next night in India
  assert.deepEqual(ours(from), [india.endpoint]);
});

test('abandoned accounts: warned after 30 days by push and email, deleted 7 days later, unless used again', async () => {
  const now = Date.now();
  const idle = await newUser(); const back = await newUser(); const fresh = await newUser();
  const sub = subscription();
  await ok(subscribe(idle.token, 'Asia/Kolkata', sub));
  await vsync(idle.token, [sealed()]);
  await seedPlain(idle.id, { weight_logs: [{ id: uuid(), ...stamp(), date: '2026-12-17', weightKg: 60 }] });
  await new Promise(res => setTimeout(res, 300));   // let the requests' own activity writes land first
  for (const u of [idle, back, fresh]) await prisma.$executeRaw`INSERT INTO notepad.activity (user_id) VALUES (${u.id}::uuid) ON CONFLICT DO NOTHING`;
  await prisma.$executeRaw`UPDATE notepad.activity SET last_seen_at = ${new Date(now - 31 * DAY)} WHERE user_id IN (${idle.id}::uuid, ${back.id}::uuid)`;
  await prisma.$executeRaw`UPDATE notepad.activity SET last_seen_at = ${new Date(now - 29 * DAY)} WHERE user_id = ${fresh.id}::uuid`;

  let from = pushed.length;
  await runInactivity(new Date(now));
  const warnedPush = pushed.slice(from).filter(p => p.endpoint === sub.endpoint);
  assert.equal(warnedPush.length, 1);
  assert.equal(warnedPush[0].body.type, 'inactive');
  assert.match(warnedPush[0].body.title, /will be deleted on/);
  const toIdle = mailed.filter(m => m.to === idle.email);
  assert.equal(toIdle.length, 1);
  assert.match(toIdle[0].text, /^Hi Asha,/);
  assert.match(toIdle[0].text, /haven't opened Koku for 30 days/);
  assert.equal(mailed.filter(m => m.to === back.email).length, 1);
  assert.equal(mailed.filter(m => m.to === fresh.email).length, 0);

  // Warned once only.
  from = mailed.length;
  await runInactivity(new Date(now + DAY));
  assert.equal(mailed.slice(from).filter(m => m.to === idle.email).length, 0);

  // `back` opens the app: the warning is lifted.
  forgetTouches();
  await ok(send('/vault', back.token));
  for (let i = 0; i < 20; i++) {
    const [r] = await prisma.$queryRaw<{ warned_at: Date | null }[]>`SELECT warned_at FROM notepad.activity WHERE user_id = ${back.id}::uuid`;
    if (!r.warned_at) break;
    await new Promise(res => setTimeout(res, 50));
  }
  const [lifted] = await prisma.$queryRaw<{ warned_at: Date | null }[]>`SELECT warned_at FROM notepad.activity WHERE user_id = ${back.id}::uuid`;
  assert.equal(lifted.warned_at, null);

  // Six days on: nothing deleted yet. Eight days on: `idle` is gone, everything with it.
  assert.equal((await runInactivity(new Date(now + 6 * DAY))).deleted, 0);
  await runInactivity(new Date(now + 8 * DAY));
  assert.equal(await prisma.user.findUnique({ where: { id: idle.id } }), null);
  for (const t of ['vault', 'vault_keys', 'push_subscriptions', 'activity', 'weight_logs']) {
    const rows = await prisma.$queryRawUnsafe(`SELECT 1 FROM notepad.${t} WHERE user_id = $1::uuid`, idle.id);
    assert.deepEqual(rows, [], t);
  }
  assert.equal((await send('/vault/sync', idle.token, { since: 0, rows: [] })).status, 401);
  assert.ok(await prisma.user.findUnique({ where: { id: back.id } }));
  assert.ok(await prisma.user.findUnique({ where: { id: fresh.id } }));
});

test('the jobs endpoint needs the cron secret', async () => {
  assert.equal((await send('/jobs/run', '', {})).status, 401);
  assert.equal((await send('/jobs/run', 'wrong-secret-wrong-secret', {})).status, 401);
  const res = await ok(send('/jobs/run', CRON, {}));
  assert.equal(res.ok, true);
  assert.equal(typeof res.reminded, 'number');
});

test('deleting an account still clears Koku when another app\'s table holds on to the sign-in row', async () => {
  const { deleteAccount } = require('../src/notify/jobs');
  const u = await newUser();
  await vsync(u.token, [sealed()]);
  await prisma.$executeRawUnsafe('CREATE TABLE public.zz_other_app (user_id uuid REFERENCES public.users (id))');
  try {
    await prisma.$executeRaw`INSERT INTO public.zz_other_app VALUES (${u.id}::uuid)`;
    await new Promise(res => setTimeout(res, 200));
    await prisma.$executeRaw`INSERT INTO notepad.activity (user_id) VALUES (${u.id}::uuid) ON CONFLICT DO NOTHING`;
    await prisma.$executeRaw`UPDATE notepad.activity SET last_seen_at = now() - interval '40 days', warned_at = now() - interval '8 days' WHERE user_id = ${u.id}::uuid`;
    assert.equal(await deleteAccount(u.id), true);
    assert.deepEqual(await prisma.$queryRaw`SELECT 1 FROM notepad.vault WHERE user_id = ${u.id}::uuid`, []);
    assert.deepEqual(await prisma.$queryRaw`SELECT 1 FROM notepad.vault_keys WHERE user_id = ${u.id}::uuid`, []);
    assert.ok(await prisma.user.findUnique({ where: { id: u.id } }));
    assert.equal((await send('/vault/sync', u.token, { since: 0, rows: [] })).status, 409);   // the device wipes itself
  } finally {
    await prisma.$executeRawUnsafe('DROP TABLE public.zz_other_app');
  }
});

test('the device\'s time zone is kept, and one Postgres doesn\'t know is ignored', async () => {
  const u = await newUser();
  const tzOf = async () => ((await prisma.$queryRaw<{ tz: string | null }[]>`SELECT tz FROM notepad.activity WHERE user_id = ${u.id}::uuid`)[0]?.tz ?? null);
  forgetTouches();
  await ok(send('/vault', u.token, undefined, { 'X-Time-Zone': 'America/New_York' }));
  for (let i = 0; i < 20 && (await tzOf()) !== 'America/New_York'; i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(await tzOf(), 'America/New_York');
  forgetTouches();
  await ok(send('/vault', u.token, undefined, { 'X-Time-Zone': 'Not/AZone' }));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await tzOf(), 'America/New_York');
});

test('the 22:30 email: on the user\'s own clock, only for what is missing today, once, and never to those who said no', async () => {
  const { runDailyEmail } = require('../src/notify/jobs');
  const row = (userId: string, tbl: string, at: string) =>
    prisma.$executeRaw`INSERT INTO notepad.vault (user_id, tbl, id, updated_at, data, rev) VALUES (${userId}::uuid, ${tbl}, ${uuid()}::uuid, ${at}::timestamptz, 'eA==', nextval('notepad.rev_seq'))`;
  const habitsOnly = await newUser(), allDone = await newUser(), both = await newUser(), optedOut = await newUser(), nothing = await newUser(false), ny = await newUser();
  for (const u of [habitsOnly, allDone, both, optedOut, nothing, ny]) {
    await prisma.$executeRaw`INSERT INTO notepad.activity (user_id) VALUES (${u.id}::uuid) ON CONFLICT DO NOTHING`;
  }
  await prisma.$executeRaw`UPDATE notepad.activity SET tz = 'America/New_York' WHERE user_id = ${ny.id}::uuid`;
  await prisma.$executeRaw`UPDATE notepad.activity SET email_daily = false WHERE user_id = ${optedOut.id}::uuid`;
  await row(habitsOnly.id, 'habits', '2026-12-01T00:00:00Z');
  await row(habitsOnly.id, 'habit_logs', '2026-12-22T18:40:00Z');      // 00:10 on the 23rd in India: not today
  for (const u of [allDone, both, optedOut, ny]) { await row(u.id, 'habits', '2026-12-01T00:00:00Z'); await row(u.id, 'nutrition_profiles', '2026-12-01T00:00:00Z'); }
  await row(allDone.id, 'food_entries', '2026-12-22T04:00:00Z');        // 09:30 in India
  await row(allDone.id, 'habit_logs', '2026-12-22T12:00:00Z');
  await row(both.id, 'food_entries', '2026-12-21T15:00:00Z');           // yesterday
  await row(optedOut.id, 'notes', '2026-12-01T00:00:00Z');
  // `nothing` never opened Koku (a sign-in shared with another app, no key, no data): never emailed.

  const mine = new Set([habitsOnly, allDone, both, optedOut, nothing, ny].map(u => u.email));
  const run = async (at: string) => {
    const from = mailed.length;
    await runDailyEmail(new Date(at));
    return mailed.slice(from).filter(m => mine.has(m.to));
  };

  assert.deepEqual(await run('2026-12-22T16:55:00Z'), []);             // 22:25 in India
  const night = await run('2026-12-22T17:01:00Z');                     // 22:31 in India, noon in New York
  const to = (u: { email: string }) => night.find(m => m.to === u.email) as any;
  // Everyone who uses Koku, missed day or not; never those who said no or never used it.
  assert.deepEqual(night.map(m => m.to).sort(), [habitsOnly.email, both.email, allDone.email].sort());
  assert.equal(to(allDone).subject, 'All done today, well done');
  assert.match(to(allDone).text, /Meals logged and habits ticked today/);
  for (const m of night) { assert.match(m.text, /^“.+”\n\nHi /); assert.match(m.html, /^<div[^>]*>\s*<p[^>]*>“/); assert.doesNotMatch(m.html, /background/); }
  assert.equal(to(habitsOnly).subject, 'Before you sleep: tick today’s habits');
  assert.match(to(habitsOnly).text, /\n\nHi Asha,\n/);
  assert.match(to(habitsOnly).text, /Tick today’s habits: http.*\/\?rhythm=week/);
  assert.doesNotMatch(to(habitsOnly).text, /open=calorie/);
  assert.equal(to(both).subject, 'Before you sleep: log today’s meals and habits');
  assert.match(to(both).html, /\/\?open=calorie.*\/\?rhythm=week/s);
  assert.match(to(both).unsubscribe, /\/api\/email\/unsubscribe\?u=.+&t=.+/);

  assert.deepEqual(await run('2026-12-22T18:00:00Z'), []);             // later the same night: not again
  assert.deepEqual((await run('2026-12-23T03:35:00Z')).map(m => m.to), [ny.email]);   // 22:35 in New York
});

test('daily email: turned off in Settings, or from the email\'s link without signing in', async () => {
  const { unsubscribeUrl } = require('../src/notify/unsubscribe');
  const u = await newUser();
  const prefs = await ok(send('/email/prefs', u.token));
  assert.equal(prefs.daily, true);
  assert.equal(prefs.available, false);   // no SMTP account in tests: Settings hides the switch
  await ok(send('/email/prefs', u.token, { daily: false }));
  assert.equal((await ok(send('/email/prefs', u.token))).daily, false);
  await ok(send('/email/prefs', u.token, { daily: true }));
  assert.equal((await send('/email/prefs', u.token, { daily: 'no' })).status, 422);

  const link = new URL(unsubscribeUrl(u.id));
  const path = `/email/unsubscribe${link.search}`;
  const page = await send(path, '');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<form method="post"/);
  assert.equal((await ok(send('/email/prefs', u.token))).daily, true);           // opening the link changes nothing
  const forged = `/email/unsubscribe?u=${u.id}&t=${'A'.repeat(43)}`;
  assert.equal((await send(forged, '', {})).status, 400);
  // The mail client's one-click POST, or the page's button with the session cookie but no CSRF header.
  const res = await send(path, '', {}, { Cookie: `notepad_token=${u.token}; notepad_csrf=abc` });
  assert.equal(res.status, 200);
  assert.equal((await ok(send('/email/prefs', u.token))).daily, false);
});

test('the thought of the day: a new one each night, a full lap before any repeats, never the same in email and notification', () => {
  const { quoteFor, QUOTES } = require('../src/notify/quotes');
  const days = Array.from({ length: QUOTES.length }, (_, i) => new Date(Date.UTC(2026, 11, 1) + i * 86_400_000).toISOString().slice(0, 10));
  assert.equal(new Set(days.map((d: string) => quoteFor(d))).size, QUOTES.length);
  assert.equal(new Set(days.map((d: string) => quoteFor(d, 1))).size, QUOTES.length);
  for (const d of days) assert.notEqual(quoteFor(d), quoteFor(d, 1));
  assert.equal(quoteFor('2026-12-22'), quoteFor('2026-12-22'));
});

/** A user who is due tonight's email, with a clock of their own so other tests' users stay out of it. */
async function dueUser() {
  const u = await newUser();
  await new Promise(r => setTimeout(r, 50));
  await prisma.$executeRaw`INSERT INTO notepad.activity (user_id) VALUES (${u.id}::uuid) ON CONFLICT DO NOTHING`;
  return u;
}
const sentOn = async (id: string) =>
  (await prisma.$queryRaw<{ d: string | null }[]>`SELECT email_sent_on::text AS d FROM notepad.activity WHERE user_id = ${id}::uuid`)[0].d;
async function withMailer<T>(sendMail: (m: any) => Promise<unknown>, run: () => Promise<T>): Promise<T> {
  const real = mailer.send;
  mailer.send = sendMail;
  try { return await run(); } finally { mailer.send = real; mailer.enabled = true; }
}

test('an email that could not be sent is tried again the same night; a refused address is not', async () => {
  const { runDailyEmail } = require('../src/notify/jobs');
  const { AddressRefused } = require('../src/notify/email');
  const night = new Date('2027-01-05T17:01:00Z');                         // 22:31 in India
  const a = await dueUser(), bad = await dueUser();
  const down = await withMailer(async () => { throw new Error('connect ETIMEDOUT'); }, () => runDailyEmail(night));
  assert.equal(down.sent, 0);
  assert.ok(down.failed >= 2);
  assert.equal(await sentOn(a.id), null);
  const got: string[] = [];
  await withMailer(async m => { if (m.to === bad.email) throw new AddressRefused('no such user'); got.push(m.to); }, () => runDailyEmail(night));
  assert.ok(got.includes(a.email));
  assert.equal(await sentOn(a.id), '2027-01-05');
  assert.equal(await sentOn(bad.id), '2027-01-05');
  got.length = 0;
  await withMailer(async m => { got.push(m.to); }, () => runDailyEmail(night));
  assert.deepEqual(got, []);
});

test('a dead mail server costs two tries, not one per user; email switched off claims nobody', async () => {
  const { runDailyEmail } = require('../src/notify/jobs');
  const night = new Date('2027-01-06T17:01:00Z');
  const all = await Promise.all(Array.from({ length: 5 }, dueUser));
  let tries = 0;
  await withMailer(async () => { tries++; throw new Error('ETIMEDOUT'); }, () => runDailyEmail(night));
  assert.equal(tries, 2);
  for (const u of all) assert.equal(await sentOn(u.id), null);
  await withMailer(async () => {}, async () => { mailer.enabled = false; assert.deepEqual(await runDailyEmail(night), { sent: 0, failed: 0 }); });
  assert.equal(await sentOn(all[0].id), null);
  await withMailer(async () => {}, () => runDailyEmail(night));
  for (const u of all) assert.equal(await sentOn(u.id), '2027-01-06');
});

test('nobody is deleted over a warning that never reached them', async () => {
  const now = Date.now();
  const u = await dueUser();
  await prisma.$executeRaw`UPDATE notepad.activity SET last_seen_at = ${new Date(now - 31 * DAY)} WHERE user_id = ${u.id}::uuid`;
  const warnedAt = async () => (await prisma.$queryRaw<{ w: Date | null }[]>`SELECT warned_at AS w FROM notepad.activity WHERE user_id = ${u.id}::uuid`)[0].w;
  await withMailer(async () => { throw new Error('ETIMEDOUT'); }, () => runInactivity(new Date(now)));
  assert.equal(await warnedAt(), null);
  await withMailer(async () => { throw new Error('ETIMEDOUT'); }, () => runInactivity(new Date(now + 8 * DAY)));
  assert.ok(await prisma.user.findUnique({ where: { id: u.id } }));
  await runInactivity(new Date(now + 8 * DAY));                            // email is back: warned now, seven days from now
  assert.ok(await warnedAt());
  assert.ok(await prisma.user.findUnique({ where: { id: u.id } }));
});

test('the jobs endpoint answers before the scheduler hangs up, and one broken job leaves the others running', async () => {
  const { answerWithin } = require('../src/routes/push.route');
  const jobs = require('../src/notify/jobs');
  const u = await dueUser();
  // Always due, whatever the time this runs: a clock where it is late evening now.
  const hour = new Date().getUTCHours();
  const shift = ((22 - hour + 24 + 12) % 24) - 12;
  const tz = `Etc/GMT${shift > 0 ? '-' : '+'}${Math.abs(shift)}`;
  await prisma.$executeRaw`UPDATE notepad.activity SET tz = ${tz} WHERE user_id = ${u.id}::uuid`;
  const slow = new Date();
  slow.setUTCMinutes(45);                                                  // 22:45 there
  let release = () => {};
  const held = new Promise<void>(r => { release = r; });
  const before = answerWithin.ms;
  answerWithin.ms = 150;
  await withMailer(async () => { await held; }, async () => {
    const run = jobs.runJobs(slow);
    const res = await send('/jobs/run', CRON, {});
    assert.equal(res.status, 202);
    assert.deepEqual(await res.json(), { ok: true, running: true });
    release();
    const done = await run;
    assert.ok(done.emailed >= 1);
    assert.deepEqual(done.errors, []);
  });
  answerWithin.ms = before;
  await prisma.$executeRawUnsafe('ALTER TABLE notepad.push_subscriptions RENAME TO push_away');
  try {
    const broken = await send('/jobs/run', CRON, {});
    assert.equal(broken.status, 503);
    const body = await broken.json() as any;
    assert.ok(body.errors.includes('reminder') && !body.errors.includes('email'));
    assert.equal(JSON.stringify(body).includes('push_away'), false);       // no database details leave
  } finally {
    await prisma.$executeRawUnsafe('ALTER TABLE notepad.push_away RENAME TO push_subscriptions');
  }
});

test('the relay: the secret in the header, a refused address told from a failure', async () => {
  const { viaRelay, AddressRefused } = require('../src/notify/email');
  let status = 200;
  const seen: { auth?: string; body: any }[] = [];
  const web = require('node:http').createServer((req: any, res: any) => {
    let s = ''; req.on('data', (c: string) => { s += c; }); req.on('end', () => { seen.push({ auth: req.headers.authorization, body: JSON.parse(s) }); res.writeHead(status, { Location: 'http://127.0.0.1:9/' }).end('{}'); });
  });
  await new Promise<void>(r => web.listen(0, '127.0.0.1', r));
  const relay = { url: `http://127.0.0.1:${web.address().port}/mail`, secret: CRON };
  const mail = { to: 'a@example.com', subject: 'S', text: 'T' };
  await viaRelay(mail, relay);
  assert.deepEqual(seen[0], { auth: `Bearer ${CRON}`, body: mail });
  status = 422; await assert.rejects(viaRelay(mail, relay), AddressRefused);
  status = 502; await assert.rejects(viaRelay(mail, relay), /502/);
  status = 401; await assert.rejects(viaRelay(mail, relay), /CRON_SECRET/);
  status = 307; await assert.rejects(viaRelay(mail, relay));               // never follows the secret elsewhere
  web.close();
});

test('food search gives saturated fat when it is known, null when not, and works without its table', async () => {
  const { token } = await newUser();
  const tag = `zq${uuid().slice(0, 6)}`;
  const [a, b] = await Promise.all(['one', 'two'].map(n => prisma.food.create({ data: { name: `${tag} ${n}`, caloriesPer100g: 100, protein: 1, carbs: 1, fat: 10, fibre: 2, source: 'test' } })));
  try {
    await prisma.$executeRaw`INSERT INTO notepad.food_details VALUES (${a.id}, 4.5)`;
    const { results } = await ok(send(`/foods/search?fast=1&q=${tag}`, token));
    assert.deepEqual(results.map((r: any) => [r.name, r.fibre, r.saturated]).sort(), [[`${tag} one`, 2, 4.5], [`${tag} two`, 2, null]]);
    await prisma.$executeRawUnsafe('ALTER TABLE notepad.food_details RENAME TO food_away');
    try {
      const again = await ok(send(`/foods/search?fast=1&q=${tag}%20one`, token));
      assert.equal(again.results[0].saturated, null);
    } finally { await prisma.$executeRawUnsafe('ALTER TABLE notepad.food_away RENAME TO food_details'); }
  } finally {
    await prisma.food.deleteMany({ where: { id: { in: [a.id, b.id] } } });
  }
});
