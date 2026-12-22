// Cookie-based fetch wrapper (from Thali). The session token is an httpOnly cookie;
// JS only reads the CSRF cookie, echoed back on every mutation. Calls go through the
// Next rewrite /api/* → backend, so cookies stay same-origin.

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/** Readable hint that a session cookie exists; the server decides if it is valid. */
export const hasSession = () => readCookie('notepad_session_exp') !== null;

/** Thrown for any non-2xx answer. Network failures stay TypeErrors from fetch. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The device's time zone: the server sends the 22:30 email by it. */
const timeZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();

export async function api<T>(path: string, opts: { body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = timeZone ? { 'X-Time-Zone': timeZone } : {};
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    const csrf = readCookie('notepad_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  const res = await fetch(`/api${path}`, {
    method: opts.body !== undefined ? 'POST' : 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: unknown } | null)?.error;
    throw new HttpError(res.status, typeof message === 'string' ? message : `Request failed (${res.status})`);
  }
  return data as T;
}
