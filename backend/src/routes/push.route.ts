import { Router, type Request, type Response } from 'express';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { env, pushEnabled } from '../config/env';
import { deleteSubscription, saveSubscription, validTimeZone } from '../notify/push';
import { runJobs } from '../notify/jobs';

//   GET  /api/push/key          → the server's public VAPID key (404 when push is off)
//   POST /api/push/subscribe    { subscription, tz }  this device gets the 22:30 reminder
//   POST /api/push/unsubscribe  { endpoint }
//   POST /api/jobs/run          Authorization: Bearer CRON_SECRET  (outside scheduler)

export const push = Router();

push.get('/key', (_req, res) => {
  if (!pushEnabled) return res.status(404).json({ error: 'Notifications are not set up on the server' });
  res.json({ key: env.VAPID_PUBLIC_KEY });
});

const Subscribe = z.object({
  subscription: z.object({
    endpoint: z.url({ protocol: /^https$/ }).max(2048),
    keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
  }),
  tz: z.string().min(1).max(64),
});
push.post('/subscribe', authenticate, async (req, res) => {
  if (!pushEnabled) return res.status(404).json({ error: 'Notifications are not set up on the server' });
  const parsed = Subscribe.safeParse(req.body);
  if (!parsed.success) return res.status(422).json({ error: 'Invalid subscription' });
  try {
    const { subscription: s, tz } = parsed.data;
    if (!(await validTimeZone(tz))) return res.status(422).json({ error: 'Unknown time zone' });
    await saveSubscription((req as AuthRequest).userId, { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, tz);
    res.json({ ok: true });
  } catch (err) {
    console.error('[push/subscribe]', err);
    res.status(503).json({ error: 'Could not turn on reminders right now' });
  }
});

push.post('/unsubscribe', authenticate, async (req, res) => {
  const parsed = z.object({ endpoint: z.string().max(2048) }).safeParse(req.body);
  if (!parsed.success) return res.status(422).json({ error: 'Invalid endpoint' });
  try {
    await deleteSubscription((req as AuthRequest).userId, parsed.data.endpoint);
    res.json({ ok: true });
  } catch (err) {
    console.error('[push/unsubscribe]', err);
    res.status(503).json({ error: 'Could not turn off reminders right now' });
  }
});

function cronAllowed(req: Request): boolean {
  const given = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
  if (!env.CRON_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(env.CRON_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Schedulers hang up after about 30 seconds and count that as a failure (cron-job.org). */
export const answerWithin = { ms: 20_000 };

export const jobs = Router();
jobs.post('/run', async (req: Request, res: Response) => {
  if (!env.CRON_SECRET) return res.status(404).json({ error: 'Not enabled' });
  if (!cronAllowed(req)) return res.status(401).json({ error: 'Unauthorized' });
  try {
    let timer: NodeJS.Timeout | undefined;
    const slow = new Promise<null>(resolve => { timer = setTimeout(resolve, answerWithin.ms, null); });
    const result = await Promise.race([runJobs(), slow]);
    clearTimeout(timer);
    // Still busy: it carries on after this answer.
    if (!result) return res.status(202).json({ ok: true, running: true });
    res.status(result.errors.length ? 503 : 200).json({ ok: !result.errors.length, ...result });
  } catch (err) {
    console.error('[jobs/run]', err);
    res.status(503).json({ error: 'Jobs failed' });
  }
});
