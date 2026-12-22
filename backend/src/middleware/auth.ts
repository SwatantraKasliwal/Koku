import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../db/client';
import { parseCookies, COOKIE, clearAuthCookies } from '../config/cookies';
import { touch } from '../notify/jobs';

// JWT_SECRET and the users table are shared with Thali, so a session is pinned to
// this app: a Thali token is not a Notepad session.
export const TOKEN_AUDIENCE = 'notepad';

export interface AuthRequest extends Request {
  userId: string;
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Prefer the httpOnly session cookie; fall back to a Bearer header so
  // non-browser API clients still work.
  const cookies = parseCookies(req);
  const header = req.headers.authorization;
  const token =
    cookies[COOKIE.TOKEN] ??
    (header?.startsWith('Bearer ') ? header.slice(7) : undefined);

  if (!token) {
    res.status(401).json({ error: 'Missing authentication' });
    return;
  }

  // Only the server can remove an httpOnly cookie, so evict a dead one here.
  const reject = () => {
    if (cookies[COOKIE.TOKEN]) clearAuthCookies(res);
    res.status(401).json({ error: 'Invalid or expired token' });
  };

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { audience: TOKEN_AUDIENCE }) as jwt.JwtPayload;
  } catch {
    reject();
    return;
  }

  try {
    const userId = payload.sub;
    // Revocation check: the token's `tv` must match the user's current
    // tokenVersion (shared with Thali's logout-everywhere).
    const user = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } })
      : null;
    if (!userId || !user || payload.tv !== user.tokenVersion) {
      reject();
      return;
    }
    (req as AuthRequest).userId = userId;
    // In use: an account in use is never deleted for being idle. The device's time zone
    // times the daily email.
    const tz = req.headers['x-time-zone'];
    touch(userId, typeof tz === 'string' && tz.length <= 64 ? tz : null);
    next();
  } catch (err) {
    // A database hiccup is not a dead session: 503 keeps the client signed in
    // and lets it retry, where a 401 would sign the user out.
    console.error('[auth] session check failed', err);
    res.status(503).json({ error: 'Service temporarily unavailable' });
  }
}
