import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { parseCookies, COOKIE } from '../config/cookies';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Routes that establish or destroy a session, exempt from the double-submit check.
 *
 * Only the server can delete the httpOnly session cookie. A client that dropped
 * its readable CSRF cookie — expiry auto-logout, an offline logout whose POST
 * never landed, cleared site data — is left sending a lone `notepad_token`.
 * Enforcing here would 403 exactly the requests that recover from that (login,
 * and the logout that clears the dead cookie), wedging the user out for good.
 * Nothing is lost: each of these overwrites or clears the session outright, and
 * SameSite=Strict already stops a forged cross-site request from carrying the
 * cookie at all.
 */
// /email/unsubscribe is authorised by a signed link, not the session: a mail client's one-click
// POST, or the page's own button, may arrive with a session cookie but no CSRF header.
const EXEMPT_PATHS = new Set(['/auth/google', '/auth/logout', '/email/unsubscribe']);

/** Constant-time string compare (guards the token check against timing probes). */
function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/**
 * Double-submit CSRF guard. Only cookie-authenticated sessions are at risk (a
 * browser auto-attaches cookies to forged cross-site requests), so we enforce
 * the check exactly when the request carries our session cookie. Bearer-token
 * clients and pre-login requests have no session cookie → nothing to forge.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  if (EXEMPT_PATHS.has(req.path.replace(/\/+$/, '').toLowerCase())) return next();

  const cookies = parseCookies(req);
  if (!cookies[COOKIE.TOKEN]) return next();   // not a cookie session → not CSRF-eligible

  const cookieToken = cookies[COOKIE.CSRF];
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    res.status(403).json({ error: 'Invalid or missing CSRF token' });
    return;
  }
  next();
}
