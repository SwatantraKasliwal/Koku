import nodemailer, { type Transporter } from 'nodemailer';
import { env, mailRelay, smtpEnabled } from '../config/env';

export interface Email { to: string; subject: string; text: string; html?: string; unsubscribe?: string }

/** refused: the address itself was turned down, so trying again won't help. failed: anything else. */
export type Outcome = 'sent' | 'refused' | 'failed' | 'off';
export class AddressRefused extends Error {}

let smtp: Transporter | null = null;
function smtpTransport() {
  const port = env.SMTP_PORT ?? 465;
  smtp ??= nodemailer.createTransport({
    pool: true,                           // one connection for a whole evening's emails
    host: env.SMTP_HOST ?? 'smtp.gmail.com',
    port,
    secure: port === 465,                 // 465: TLS from the start; 587: upgraded with STARTTLS
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 15_000,
  });
  return smtp;
}

async function viaSmtp(m: Email): Promise<void> {
  try {
    await smtpTransport().sendMail({
      from: env.EMAIL_FROM ?? `Koku <${env.SMTP_USER}>`, replyTo: env.SMTP_USER, to: m.to, subject: m.subject, text: m.text, html: m.html,
      // One-click unsubscribe (RFC 8058): Gmail shows it beside the sender and expects it on regular mail.
      ...(m.unsubscribe && { list: { unsubscribe: m.unsubscribe }, headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
    });
  } catch (err) {
    const { responseCode, command } = err as { responseCode?: number; command?: string };
    if (command === 'RCPT TO' && responseCode && responseCode >= 500) throw new AddressRefused((err as Error).message);
    throw err;
  }
}

/** Over https to the web app, which sends it (frontend/src/app/mail/route.ts): for hosts that close the mail ports. */
export async function viaRelay(m: Email, relay = mailRelay): Promise<void> {
  const res = await fetch(relay!.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${relay!.secret}` },
    body: JSON.stringify(m),
    redirect: 'error',                    // the secret goes to that address and no other
    signal: AbortSignal.timeout(28_000),
  });
  if (res.ok) return;
  if (res.status === 422) throw new AddressRefused('the mail server refused the address');
  const hint = res.status === 404 ? ' (are SMTP_USER, SMTP_PASS and CRON_SECRET set where the web app runs?)'
    : res.status === 401 ? ' (CRON_SECRET differs between the web app and the server)' : '';
  throw new Error(`mail relay answered ${res.status}${hint}`);
}

/** How email leaves: through the web app when a relay is set, else SMTP. Tests swap `send` and set `enabled`. */
export const mailer = {
  enabled: Boolean(mailRelay) || smtpEnabled,
  send: (mailRelay ? viaRelay : viaSmtp) as (m: Email) => Promise<unknown>,
};

export async function sendEmail(m: Email): Promise<Outcome> {
  if (!mailer.enabled) return 'off';
  try {
    await mailer.send(m);
    return 'sent';
  } catch (err) {
    console.error('[email] failed', (err as Error).message);
    return err instanceof AddressRefused ? 'refused' : 'failed';
  }
}
