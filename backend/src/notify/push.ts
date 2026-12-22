import webpush from 'web-push';
import { prisma } from '../db/client';
import { env, pushEnabled } from '../config/env';

if (pushEnabled) webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);

/**
 * What a push carries. The nightly one carries nothing about the user: the device writes
 * its own message from the notebook it holds (frontend/public/sw.js), because the server
 * can't read the notebook. Payloads are encrypted to the device by the Web Push protocol.
 */
export type Payload =
  | { type: 'nightly'; quote: string }
  | { type: 'inactive'; title: string; body: string };

export interface Sub { endpoint: string; p256dh: string; auth: string }

/** How pushes leave. Tests swap `send` and set `enabled`. */
export const transport = {
  enabled: pushEnabled,
  send: (sub: Sub, body: string) =>
    webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { TTL: 4 * 3600 }),
};

/** Sends to each device; forgets the ones the push service says are gone. Returns how many took it. */
export async function sendTo<S extends Sub>(subs: S[], payload: Payload | ((sub: S) => Payload)): Promise<number> {
  if (!transport.enabled || !subs.length) return 0;
  const dead: string[] = [];
  let sent = 0;
  await Promise.all(subs.map(async sub => {
    try {
      await transport.send(sub, JSON.stringify(typeof payload === 'function' ? payload(sub) : payload));
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) dead.push(sub.endpoint);
      else console.error('[push] send failed', status, (err as Error).message);
    }
  }));
  if (dead.length) await prisma.$executeRaw`DELETE FROM notepad.push_subscriptions WHERE endpoint = ANY(${dead}::text[])`;
  return sent;
}

export async function sendToUser(userId: string, payload: Payload): Promise<number> {
  const subs = await prisma.$queryRaw<Sub[]>`SELECT endpoint, p256dh, auth FROM notepad.push_subscriptions WHERE user_id = ${userId}::uuid`;
  return sendTo(subs, payload);
}

export async function validTimeZone(tz: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = ${tz}) AS ok`;
  return rows[0]?.ok === true;
}

/** Stores this device, or moves it to whoever is signed in on it now. */
export async function saveSubscription(userId: string, sub: Sub, tz: string): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO notepad.push_subscriptions (endpoint, user_id, p256dh, auth, tz)
    VALUES (${sub.endpoint}, ${userId}::uuid, ${sub.p256dh}, ${sub.auth}, ${tz})
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, tz = EXCLUDED.tz`;
}

export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM notepad.push_subscriptions WHERE endpoint = ${endpoint} AND user_id = ${userId}::uuid`;
}
