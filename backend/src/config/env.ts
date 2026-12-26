import './loadEnv';
import { z } from 'zod';

// Same variable names as Thali's backend/.env, so its values can be copied over.
/** Optional, and a blank `NAME=` line in .env counts as unset. */
const opt = <T extends z.ZodType>(t: T) => z.preprocess(v => (v === '' ? undefined : v), t.optional());

const schema = z
  .object({
    PORT:             z.string().default('5050'),
    NODE_ENV:         z.enum(['development', 'production', 'test']).default('development'),
    DATABASE_URL:     z.string().min(1),
    JWT_SECRET:       z.string().min(1),
    JWT_EXPIRES_IN:   z.string().default('30d'),
    // Comma-separated browser origins allowed by CORS.
    CLIENT_URL:       z.string().default('http://localhost:3000'),
    GOOGLE_CLIENT_ID: z.string().min(1),
    // USDA FoodData Central key. Falls back to the heavily limited DEMO_KEY.
    FDC_API_KEY:      z.string().optional(),
    // Shared rate-limit store, needed only with more than one instance.
    REDIS_URL:        z.string().optional(),
    // Web Push (the 22:30 reminder and the inactivity warning). Both keys or the feature is
    // off. Make a pair with: npx web-push generate-vapid-keys
    VAPID_PUBLIC_KEY:  opt(z.string()),
    VAPID_PRIVATE_KEY: opt(z.string()),
    VAPID_SUBJECT:     z.preprocess(v => (v === '' ? undefined : v), z.string().default('mailto:admin@example.com')),
    // Email for the inactivity warning, over SMTP: a Gmail address with an app password works,
    // no domain needed. Unset: push only.
    SMTP_HOST:        opt(z.string()),       // default smtp.gmail.com
    SMTP_PORT:        opt(z.coerce.number().int().positive()),   // default 465
    SMTP_USER:        opt(z.string()),       // e.g. koku.reminders@gmail.com
    SMTP_PASS:        opt(z.string()),       // Gmail: a 16-letter app password, not the account password
    EMAIL_FROM:       opt(z.string()),       // e.g. "Koku <koku.reminders@gmail.com>"; SMTP default: SMTP_USER
    // Where the web app sends email for this server, on hosts that close the mail ports. On
    // Render it is APP_URL/mail unless set; "off" there means SMTP from here (a paid instance).
    MAIL_RELAY_URL:   opt(z.union([z.literal('off'), z.url({ protocol: /^https?$/ })])),
    // The app's address, for links in emails. Defaults to the first CLIENT_URL.
    APP_URL:          opt(z.string()),
    // Lets an outside scheduler run the jobs (POST /api/jobs/run) on hosts that sleep when idle.
    CRON_SECRET:      opt(z.string().min(16)),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV !== 'production') return;
    if (val.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 characters in production',
      });
    }
    if (!/sslmode=require|ssl=true|sslmode=verify/i.test(val.DATABASE_URL)) {
      console.warn('DATABASE_URL has no sslmode=require: database traffic may be unencrypted.');
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:\n', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const allowedOrigins = env.CLIENT_URL.split(',').map(o => o.trim()).filter(Boolean);

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
export const smtpEnabled = Boolean(env.SMTP_USER && env.SMTP_PASS);
export const appUrl = (env.APP_URL ?? allowedOrigins[0] ?? 'http://localhost:3000').replace(/\/+$/, '');

/** Render sets RENDER on its servers; its free ones can't reach a mail server. */
const relayUrl = env.MAIL_RELAY_URL === 'off' ? undefined
  : env.MAIL_RELAY_URL ?? (process.env.RENDER && appUrl.startsWith('https://') ? `${appUrl}/mail` : undefined);
export const mailRelay = relayUrl && env.CRON_SECRET ? { url: relayUrl, secret: env.CRON_SECRET } : null;
export const emailEnabled = Boolean(mailRelay) || smtpEnabled;
