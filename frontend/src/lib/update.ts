import { useSyncExternalStore } from 'react';

// An installed app can stay open for weeks, running the release it was opened with.
// Each build carries an id; the server's answer at /version says which one is current.

const CHECK_EVERY = 15 * 60_000;

/** The version waiting on the server, or null while this one is the latest. */
let waiting: { build: string; version: string } | null = null;
const listeners = new Set<() => void>();
export const useUpdate = () => useSyncExternalStore(
  fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => waiting, () => null,
);

/** false = could not ask. */
export async function checkForUpdate(): Promise<boolean> {
  if (process.env.NODE_ENV !== 'production') return true;
  try {
    const res = await fetch('/version', { cache: 'no-store' });
    if (!res.ok) return false;
    const latest = await res.json() as { build: string; version: string };
    const next = latest.build === process.env.BUILD_ID ? null : latest;
    if (next?.build !== waiting?.build) { waiting = next; listeners.forEach(fn => fn()); }
    return true;
  } catch {
    return false;   // offline: asked again later
  }
}

/** Checks now, every time the app comes back to the front, and every 15 minutes. */
export function watchForUpdates(): () => void {
  const check = () => { if (document.visibilityState === 'visible' && navigator.onLine) void checkForUpdate(); };
  check();
  document.addEventListener('visibilitychange', check);
  const timer = setInterval(check, CHECK_EVERY);
  return () => { document.removeEventListener('visibilitychange', check); clearInterval(timer); };
}
