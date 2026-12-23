import nodemailer, { type Transporter } from 'nodemailer';
import { emailEnabled, env } from '../config/env';

export interface Email { to: string; subject: string; text: string; html?: string; unsubscribe?: string }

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

async function viaSmtp(m: Email): Promise<boolean> {
  await smtpTransport().sendMail({
    from: env.EMAIL_FROM ?? `Koku <${env.SMTP_USER}>`, replyTo: env.SMTP_USER, to: m.to, subject: m.subject, text: m.text, html: m.html,
    // One-click unsubscribe (RFC 8058): Gmail shows it beside the sender and expects it on regular mail.
    ...(m.unsubscribe && { list: { unsubscribe: m.unsubscribe }, headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
  });
  return true;
}

/** How email leaves: SMTP (Gmail). Tests swap `send` and set `enabled`. */
export const mailer = {
  enabled: emailEnabled,
  send: viaSmtp,
};

export async function sendEmail(m: Email): Promise<boolean> {
  if (!mailer.enabled) return false;
  try {
    return await mailer.send(m);
  } catch (err) {
    console.error('[email] failed', (err as Error).message);
    return false;
  }
}
