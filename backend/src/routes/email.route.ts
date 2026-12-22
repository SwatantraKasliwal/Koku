import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { prisma } from '../db/client';
import { emailEnabled } from '../config/env';
import { validUnsubscribe } from '../notify/unsubscribe';

//   GET  /api/email/prefs        → { daily, available }
//   POST /api/email/prefs        { daily }
//   GET  /api/email/unsubscribe  ?u=&t=  a page with one button (link scanners only GET)
//   POST /api/email/unsubscribe  ?u=&t=  that button, or the mail client's one-click

const router = Router();

async function setDaily(userId: string, daily: boolean) {
  await prisma.$executeRaw`
    INSERT INTO notepad.activity (user_id, email_daily) VALUES (${userId}::uuid, ${daily})
    ON CONFLICT (user_id) DO UPDATE SET email_daily = EXCLUDED.email_daily`;
}

router.get('/prefs', authenticate, async (req, res) => {
  try {
    const rows = await prisma.$queryRaw<{ daily: boolean }[]>`SELECT email_daily AS daily FROM notepad.activity WHERE user_id = ${(req as AuthRequest).userId}::uuid`;
    res.set('Cache-Control', 'no-store').json({ daily: rows[0]?.daily ?? true, available: emailEnabled });
  } catch (err) {
    console.error('[email/prefs]', err);
    res.status(503).json({ error: 'Could not load right now' });
  }
});

router.post('/prefs', authenticate, async (req, res) => {
  const parsed = z.strictObject({ daily: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(422).json({ error: 'daily must be true or false' });
  try {
    await setDaily((req as AuthRequest).userId, parsed.data.daily);
    res.json({ daily: parsed.data.daily });
  } catch (err) {
    console.error('[email/prefs]', err);
    res.status(503).json({ error: 'Could not save right now' });
  }
});

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:15vh auto;padding:0 20px;line-height:1.5;color:#111">
<h1 style="font-size:22px">${title}</h1>${body}</body></html>`;

router.get('/unsubscribe', (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  if (!validUnsubscribe(req.query.u, req.query.t)) return res.status(400).type('html').send(page('Link not valid', '<p>This link is broken or out of date. You can turn the emails off in Koku’s Settings.</p>'));
  const action = `?u=${encodeURIComponent(req.query.u as string)}&t=${encodeURIComponent(req.query.t as string)}`;
  res.type('html').send(page('Stop daily reminder emails?', `<p>You won’t get the 10:30 pm email about meals and habits any more. You can turn it back on in Koku’s Settings.</p>
<form method="post" action="${action}"><button style="padding:12px 18px;border:0;border-radius:10px;background:#111;color:#fff;font-size:15px">Stop the emails</button></form>`));
});

router.post('/unsubscribe', async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  if (!validUnsubscribe(req.query.u, req.query.t)) return res.status(400).type('html').send(page('Link not valid', '<p>You can turn the emails off in Koku’s Settings.</p>'));
  try {
    await setDaily(req.query.u as string, false);
    res.type('html').send(page('Done', '<p>No more daily reminder emails. You can turn them back on in Koku’s Settings.</p>'));
  } catch (err) {
    console.error('[email/unsubscribe]', err);
    res.status(503).type('html').send(page('Try again later', '<p>That didn’t work just now. Please try the link again in a minute.</p>'));
  }
});

export default router;
