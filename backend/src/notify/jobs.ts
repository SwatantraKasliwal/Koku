import { prisma } from '../db/client';
import { appUrl, env } from '../config/env';
import { mailer, sendEmail } from './email';
import { unsubscribeUrl } from './unsubscribe';
import { quoteFor } from './quotes';
import { sendTo, sendToUser, type Sub } from './push';

// ─── Activity ───────────────────────────────────────────────────────────────

const TOUCH_EVERY = 10 * 60_000;
const touched = new Map<string, number>();

/** The user is using the app: restart their 30 days and lift any warning. At most every 10 minutes. */
export function touch(userId: string, tz: string | null = null, now = Date.now()): void {
  if ((touched.get(userId) ?? 0) > now - TOUCH_EVERY) return;
  touched.set(userId, now);
  // A time zone Postgres doesn't know is dropped, so it can never break the email query.
  prisma.$executeRaw`
    INSERT INTO notepad.activity (user_id, last_seen_at, tz)
    VALUES (${userId}::uuid, now(), (SELECT name FROM pg_timezone_names WHERE name = ${tz}))
    ON CONFLICT (user_id) DO UPDATE SET last_seen_at = now(), warned_at = NULL,
      tz = COALESCE(EXCLUDED.tz, notepad.activity.tz)`
    .catch(err => { touched.delete(userId); console.error('[activity]', err); });
}
export const forgetTouches = () => touched.clear();

// ─── The 22:30 reminder ─────────────────────────────────────────────────────

export const REMIND_AT = '22:30';

/**
 * Every device whose own clock has passed 22:30 today and that hasn't had tonight's reminder.
 * Claimed before sending, so overlapping runs never send twice. Runs that come late still
 * send, until midnight on the device.
 */
export async function runNightly(now = new Date()): Promise<number> {
  const due = await prisma.$queryRaw<(Sub & { day: string })[]>`
    UPDATE notepad.push_subscriptions s
    SET last_sent_on = (${now}::timestamptz AT TIME ZONE s.tz)::date
    WHERE (${now}::timestamptz AT TIME ZONE s.tz)::time >= ${REMIND_AT}::time
      AND s.last_sent_on IS DISTINCT FROM (${now}::timestamptz AT TIME ZONE s.tz)::date
    RETURNING s.endpoint, s.p256dh, s.auth, to_char((${now}::timestamptz AT TIME ZONE s.tz)::date, 'YYYY-MM-DD') AS day`;
  return sendTo(due, s => ({ type: 'nightly', quote: quoteFor(s.day) }));
}

// ─── The 22:30 email ────────────────────────────────────────────────────────

/** Until a device has said where it is. */
export const DEFAULT_TZ = 'Asia/Kolkata';

interface Due { id: string; email: string; name: string | null; tz: string; day: string }
interface DayStatus { uses: boolean; tracksFood: boolean; tracksHabits: boolean; foodToday: boolean; habitsToday: boolean }

/**
 * What the server can tell without reading anything: which kinds of rows exist, and whether
 * any meal or habit tick was written on the user's day. Plain tables count too, for someone
 * who hasn't opened the encrypted version yet.
 */
async function dayStatus(userId: string, day: string, tz: string): Promise<DayStatus> {
  const [s] = await prisma.$queryRaw<DayStatus[]>`
    WITH v AS (SELECT tbl, updated_at FROM notepad.vault WHERE user_id = ${userId}::uuid AND deleted_at IS NULL),
         span AS (SELECT (${day}::date::timestamp AT TIME ZONE ${tz}) AS a, ((${day}::date + 1)::timestamp AT TIME ZONE ${tz}) AS b)
    SELECT
      EXISTS (SELECT 1 FROM notepad.vault_keys WHERE user_id = ${userId}::uuid)
        OR EXISTS (SELECT 1 FROM v)
        OR EXISTS (SELECT 1 FROM notepad.notes WHERE user_id = ${userId}::uuid AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM notepad.habits WHERE user_id = ${userId}::uuid AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM notepad.money_sources WHERE user_id = ${userId}::uuid AND deleted_at IS NULL) AS uses,
      EXISTS (SELECT 1 FROM v WHERE tbl IN ('nutrition_profiles', 'food_entries'))
        OR EXISTS (SELECT 1 FROM notepad.nutrition_profiles WHERE user_id = ${userId}::uuid AND deleted_at IS NULL)
        OR EXISTS (SELECT 1 FROM notepad.food_entries WHERE user_id = ${userId}::uuid AND deleted_at IS NULL) AS "tracksFood",
      EXISTS (SELECT 1 FROM v WHERE tbl = 'habits')
        OR EXISTS (SELECT 1 FROM notepad.habits WHERE user_id = ${userId}::uuid AND deleted_at IS NULL) AS "tracksHabits",
      EXISTS (SELECT 1 FROM v, span WHERE tbl = 'food_entries' AND updated_at >= span.a AND updated_at < span.b) AS "foodToday",
      EXISTS (SELECT 1 FROM v, span WHERE tbl = 'habit_logs' AND updated_at >= span.a AND updated_at < span.b) AS "habitsToday"`;
  return s;
}

/**
 * Tonight's email: what is still missing with a link straight to it, or a well done, and
 * always the thought of the day. null only for someone who has never used Koku.
 */
export function dailyEmail(u: { name: string | null }, s: DayStatus, unsubscribe: string, quote: string) {
  if (!s.uses) return null;
  const food = s.tracksFood && !s.foodToday;
  const habits = s.tracksHabits && !s.habitsToday;
  const meals = `${appUrl}/?open=calorie`, ticks = `${appUrl}/?rhythm=week`;
  let subject: string, line: string;
  let links: [string, string][];
  if (food || habits) {
    subject = food && habits ? 'Before you sleep: log today’s meals and habits'
      : food ? 'Before you sleep: log today’s meals' : 'Before you sleep: tick today’s habits';
    line = (food && habits ? 'You haven’t logged any meals in Koku today, and no habits are ticked yet.'
      : food ? 'You haven’t logged any meals in Koku today.' : 'No habits are ticked in Koku today yet.') + ' It takes a minute:';
    links = [...(food ? [['Log today’s meals', meals] as [string, string]] : []), ...(habits ? [['Tick today’s habits', ticks] as [string, string]] : [])];
  } else if (s.tracksFood || s.tracksHabits) {
    subject = 'All done today, well done';
    line = `${[s.tracksFood && 'Meals logged', s.tracksHabits && (s.tracksFood ? 'habits ticked' : 'Habits ticked')].filter(Boolean).join(' and ')} today. Well done — see you tomorrow.`;
    links = [['Open Koku', appUrl]];
  } else {
    subject = 'A thought for tonight';
    line = 'Koku is ready when you are: log a meal or start a habit, and it will keep count for you.';
    links = [['Log a meal', meals], ['Start a habit', ticks]];
  }
  const hi = `Hi${u.name ? ` ${u.name.split(' ')[0]}` : ''},`;
  // The day's thought first, then the day. Plain and personal on purpose: no buttons, banners or
  // coloured boxes, which mail filters read as marketing.
  const text = [`“${quote}”`, '', hi, '', line, '', ...links.map(([l, h]) => `${l}: ${h}`), '', '— Koku', '', `Don’t want these emails? ${unsubscribe}`].join('\n');
  const esc = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const link = ([l, href]: [string, string]) => `<a href="${esc(href)}">${esc(l)}</a>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:520px">
<p style="font-size:18px;font-style:italic;margin:0 0 20px">“${esc(quote)}”</p>
<p>${esc(hi)}</p><p>${esc(line)}</p><p>${links.map(link).join('<br>')}</p>
<p>— Koku</p>
<p style="color:#666;font-size:12px">Don’t want these emails? <a href="${esc(unsubscribe)}" style="color:#666">Unsubscribe</a></p></div>`;
  return { subject, text, html };
}

/** Emails that fail one after another mean the mail server can't be reached: the rest wait for the next run. */
const GIVE_UP_AFTER = 2;

/**
 * Everyone who wants it, whose own clock has passed 22:30 and who hasn't had tonight's:
 * claimed first, then emailed, missed day or not. An email that couldn't be sent gives its
 * claim back, so the next run tries again, until midnight on the user's clock.
 */
export async function runDailyEmail(now = new Date()): Promise<{ sent: number; failed: number }> {
  if (!mailer.enabled) return { sent: 0, failed: 0 };
  const due = await prisma.$queryRaw<Due[]>`
    UPDATE notepad.activity a
    SET email_sent_on = (${now}::timestamptz AT TIME ZONE COALESCE(a.tz, ${DEFAULT_TZ}))::date
    FROM public.users u
    WHERE u.id = a.user_id AND a.email_daily
      AND (${now}::timestamptz AT TIME ZONE COALESCE(a.tz, ${DEFAULT_TZ}))::time >= ${REMIND_AT}::time
      AND a.email_sent_on IS DISTINCT FROM (${now}::timestamptz AT TIME ZONE COALESCE(a.tz, ${DEFAULT_TZ}))::date
    RETURNING u.id::text AS id, u.email, u.name, COALESCE(a.tz, ${DEFAULT_TZ}) AS tz,
      to_char((${now}::timestamptz AT TIME ZONE COALESCE(a.tz, ${DEFAULT_TZ}))::date, 'YYYY-MM-DD') AS day`;
  let sent = 0, inARow = 0;
  const unsent: Due[] = [];
  for (const u of due) {
    if (inARow >= GIVE_UP_AFTER) { unsent.push(u); continue; }
    try {
      const unsubscribe = unsubscribeUrl(u.id);
      const mail = dailyEmail(u, await dayStatus(u.id, u.day, u.tz), unsubscribe, quoteFor(u.day, 1));
      if (!mail) continue;
      const outcome = await sendEmail({ to: u.email, ...mail, unsubscribe });
      if (outcome === 'failed') { unsent.push(u); inARow++; } else inARow = 0;
      if (outcome === 'sent') sent++;
    } catch (err) {
      console.error('[daily email]', err);
      unsent.push(u);
      inARow++;
    }
  }
  if (unsent.length) {
    await prisma.$executeRaw`UPDATE notepad.activity SET email_sent_on = NULL WHERE user_id = ANY(${unsent.map(u => u.id)}::uuid[])`;
  }
  if (sent || unsent.length) console.log(`[daily email] sent ${sent}, to try again ${unsent.length}`);
  return { sent, failed: unsent.length };
}

// ─── Abandoned accounts ─────────────────────────────────────────────────────

export const IDLE_DAYS = 30;
export const GRACE_DAYS = 7;
const DAY = 86_400_000;

const longDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Warns whoever has been away 30 days, and deletes whoever was warned 7 days ago and stayed away. */
export async function runInactivity(now = new Date()): Promise<{ warned: number; deleted: number }> {
  // Someone with no record yet (signed up before this existed) starts counting now.
  await prisma.$executeRaw`INSERT INTO notepad.activity (user_id, last_seen_at) SELECT id, ${now} FROM public.users ON CONFLICT DO NOTHING`;

  const warn = await prisma.$queryRaw<{ id: string; email: string; name: string | null }[]>`
    UPDATE notepad.activity a SET warned_at = ${now}
    FROM public.users u
    WHERE u.id = a.user_id AND a.warned_at IS NULL
      AND a.last_seen_at < ${now}::timestamptz - make_interval(days => ${IDLE_DAYS}::int)
    RETURNING u.id::text AS id, u.email, u.name`;
  let warned = 0, inARow = 0;
  for (const u of warn) {
    const on = longDate(new Date(now.getTime() + GRACE_DAYS * DAY));
    const body = `You haven't opened Koku for ${IDLE_DAYS} days. Open it before ${on} to keep your notes, or your account and everything in it will be deleted.`;
    const pushed = await sendToUser(u.id, { type: 'inactive', title: `Your Koku account will be deleted on ${on}`, body });
    const emailed = inARow >= GIVE_UP_AFTER ? 'failed' : await sendEmail({
      to: u.email,
      subject: `Your Koku account will be deleted on ${on}`,
      text: [
        `Hi${u.name ? ` ${u.name.split(' ')[0]}` : ''},`,
        '',
        `You haven't opened Koku for ${IDLE_DAYS} days. Accounts that stay unused are deleted, so on ${on} your account and everything in it — notes, food, money, habits — will be deleted for good.`,
        '',
        `To keep it, just open Koku before then: ${appUrl}`,
        '',
        'If you no longer need it, there is nothing to do.',
      ].join('\n'),
    });
    inARow = emailed === 'failed' ? inARow + 1 : 0;
    // Nobody loses an account over a warning that never left: it is taken back and tried again.
    if (!pushed && (emailed === 'failed' || emailed === 'off')) {
      await prisma.$executeRaw`UPDATE notepad.activity SET warned_at = NULL WHERE user_id = ${u.id}::uuid`;
    } else warned++;
  }

  const doomed = await prisma.$queryRaw<{ id: string }[]>`
    SELECT user_id::text AS id FROM notepad.activity
    WHERE warned_at IS NOT NULL AND last_seen_at < warned_at
      AND warned_at < ${now}::timestamptz - make_interval(days => ${GRACE_DAYS}::int)`;
  let deleted = 0;
  for (const { id } of doomed) if (await deleteAccount(id, now)) deleted++;
  if (warned || deleted) console.log(`[inactivity] warned ${warned}, deleted ${deleted}`);
  return { warned, deleted };
}

/** Koku's tables, children first. */
const KOKU_TABLES = [
  'food_entries', 'transactions', 'supplement_logs', 'supplement_entries', 'habit_logs', 'habit_goals', 'habit_states',
  'day_marks', 'weight_logs', 'notes', 'money_sources', 'supplements', 'habits', 'nutrition_profiles',
  'vault', 'vault_keys', 'push_subscriptions', 'activity',
];

/**
 * Deletes the account and everything in it, if it is still abandoned (checked again under
 * the user's sync lock, so a device syncing right now wins). Then the sign-in row itself;
 * if another app's table still points at it, the row stays and the rest is gone anyway.
 */
export async function deleteAccount(userId: string, now = new Date()): Promise<boolean> {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
    const still = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM notepad.activity
      WHERE user_id = ${userId}::uuid AND warned_at IS NOT NULL AND last_seen_at < warned_at
        AND warned_at < ${now}::timestamptz - make_interval(days => ${GRACE_DAYS}::int)`;
    if (!still.length) return false;
    for (const t of KOKU_TABLES) await tx.$executeRawUnsafe(`DELETE FROM notepad.${t} WHERE user_id = $1::uuid`, userId);
    await tx.$executeRawUnsafe('SAVEPOINT sign_in');
    try {
      await tx.$executeRaw`DELETE FROM public.users WHERE id = ${userId}::uuid`;
    } catch (err) {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sign_in');
      console.error('[inactivity] sign-in row kept: another table still refers to it', (err as { code?: string }).code ?? '');
    }
    return true;
  }, { maxWait: 10_000, timeout: 60_000 });
}

// ─── Running them ───────────────────────────────────────────────────────────

export interface JobsResult { reminded: number; emailed: number; emailsFailed: number; warned: number; deleted: number; /** Jobs that broke. */ errors: string[] }
let running: Promise<JobsResult> | null = null;

/** Every job, once. Overlapping calls share one run, and one that breaks doesn't stop the others. */
export function runJobs(now = new Date()): Promise<JobsResult> {
  running ??= (async () => {
    const errors: string[] = [];
    const attempt = async <T>(name: string, job: () => Promise<T>, otherwise: T): Promise<T> => {
      try { return await job(); } catch (err) { console.error(`[jobs] ${name}`, err); errors.push(name); return otherwise; }
    };
    try {
      const reminded = await attempt('reminder', () => runNightly(now), 0);
      const email = await attempt('email', () => runDailyEmail(now), { sent: 0, failed: 0 });
      const inactive = await attempt('inactivity', () => runInactivity(now), { warned: 0, deleted: 0 });
      return { reminded, emailed: email.sent, emailsFailed: email.failed, ...inactive, errors };
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Every 5 minutes inside the server. Hosts that sleep when idle also call POST /api/jobs/run. */
export function startJobs(): void {
  if (env.NODE_ENV === 'test') return;
  const tick = () => { runJobs().catch(err => console.error('[jobs]', err)); };
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 5 * 60_000).unref();
}
