import { timingSafeEqual } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';

// Sends one email for the backend. Render's free servers can't reach a mail server (ports 25,
// 465 and 587 are closed there); Vercel's can. The backend calls this over https with the
// secret both sides share (CRON_SECRET), one email a call. See backend/src/notify/email.ts.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

let smtp: Transporter | null = null;
function transport() {
  const port = Number(process.env.SMTP_PORT || 465);
  smtp ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  return smtp;
}

function allowed(req: Request, secret: string): boolean {
  const a = Buffer.from(req.headers.get('authorization') ?? ''), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

const line = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\r\n]/.test(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 100_000;

export async function POST(req: Request) {
  const { CRON_SECRET: secret, SMTP_USER: user, SMTP_PASS: pass, EMAIL_FROM: from } = process.env;
  if (!secret || secret.length < 16 || !user || !pass) return Response.json({ error: 'Email is not set up here' }, { status: 404 });
  if (!allowed(req, secret)) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const m = await req.json().catch(() => null) as Record<string, unknown> | null;
  // One plain address: never a list, never a header smuggled in.
  if (!m || !line(m.to, 254) || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(m.to) || !line(m.subject, 300) || !text(m.text)
    || (m.html !== undefined && !text(m.html)) || (m.unsubscribe !== undefined && !line(m.unsubscribe, 1000))) {
    return Response.json({ error: 'Invalid email' }, { status: 400 });
  }
  try {
    await transport().sendMail({
      from: from || `Koku <${user}>`, replyTo: user, to: m.to, subject: m.subject, text: m.text, html: m.html as string | undefined,
      // One-click unsubscribe (RFC 8058): Gmail shows it beside the sender and expects it on regular mail.
      ...(m.unsubscribe !== undefined && { list: { unsubscribe: m.unsubscribe as string }, headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
    });
    return Response.json({ ok: true });
  } catch (err) {
    const { responseCode, command, message } = err as { responseCode?: number; command?: string; message: string };
    console.error('[mail] failed', responseCode ?? '', message);
    // 422: this address was refused for good, trying again won't help.
    const refused = command === 'RCPT TO' && !!responseCode && responseCode >= 500;
    return Response.json({ error: refused ? 'Address refused' : 'Could not send' }, { status: refused ? 422 : 502 });
  }
}
