import { createHmac, timingSafeEqual } from 'crypto';
import { appUrl, env } from '../config/env';

// The link in each daily email that turns it off without signing in: the user's id, signed.

const sign = (userId: string) => createHmac('sha256', env.JWT_SECRET).update(`email-unsubscribe:${userId}`).digest('base64url');

export const unsubscribeUrl = (userId: string) =>
  `${appUrl}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${sign(userId)}`;

export function validUnsubscribe(userId: unknown, token: unknown): userId is string {
  if (typeof userId !== 'string' || typeof token !== 'string' || !/^[0-9a-f-]{36}$/i.test(userId)) return false;
  const a = Buffer.from(token), b = Buffer.from(sign(userId));
  return a.length === b.length && timingSafeEqual(a, b);
}
