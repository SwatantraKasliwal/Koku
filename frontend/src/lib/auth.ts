import { useSyncExternalStore } from 'react';
import { api, hasSession, HttpError } from './api.ts';
import { closeStore, eraseStore, openStore } from './store.ts';
import type { User } from './types.ts';

/**
 * Who is signed in. Remembered on the device so the notebook opens without a
 * connection; the server is still asked on every sync.
 */
export type Auth =
  | { phase: 'starting' }
  | { phase: 'signed-out'; expired?: User }   // expired: their notebook is still on this device
  | { phase: 'signed-in'; user: User };

const USER_KEY = 'notepad_user';
const LOGOUT_KEY = 'notepad_logout_pending';

let auth: Auth = { phase: 'starting' };
const starting = auth;
const listeners = new Set<() => void>();
const set = (a: Auth) => { auth = a; listeners.forEach(fn => fn()); };

export const useAuth = () => useSyncExternalStore(
  fn => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  () => auth,
  () => starting,
);

function remembered(): User | null {
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
    return u && typeof u.id === 'string' ? u : null;
  } catch { return null; }
}

async function enter(user: User) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  await openStore(user.id, () => {
    // The session ended. Unsent changes stay on the device until the same person
    // signs in again, so nothing written is lost.
    set({ phase: 'signed-out', expired: user });
    closeStore();
  });
  set({ phase: 'signed-in', user });
}

/** The session cookie is httpOnly: only the server can clear it, so retry until it has. */
async function finishLogout() {
  if (!localStorage.getItem(LOGOUT_KEY)) return;
  await api('/auth/logout', { body: {} });
  localStorage.removeItem(LOGOUT_KEY);
}

let started = false;
export async function startAuth() {
  if (started) return;
  started = true;
  if (localStorage.getItem(LOGOUT_KEY)) {
    set({ phase: 'signed-out' });
    window.addEventListener('online', () => { finishLogout().catch(() => {}); });
    await finishLogout().catch(() => {});
    return;
  }
  const user = remembered();
  if (user) return enter(user);
  if (!hasSession()) return set({ phase: 'signed-out' });
  try {
    await enter(await api<User>('/auth/me'));
  } catch {
    set({ phase: 'signed-out' });
  }
}

export async function signInWithGoogle(credential: string) {
  try {
    const { user } = await api<{ user: User }>('/auth/google', { body: { credential } });
    localStorage.removeItem(LOGOUT_KEY);
    await enter(user);
  } catch (err) {
    throw new Error(err instanceof HttpError ? err.message : 'Could not reach the server. Check your connection.');
  }
}

export async function signOut(user: User) {
  localStorage.setItem(LOGOUT_KEY, '1');
  localStorage.removeItem(USER_KEY);
  for (const k of Object.keys(localStorage)) if (k.startsWith('notepad_loans_skipped_')) localStorage.removeItem(k);
  await eraseStore(user.id);
  set({ phase: 'signed-out' });
  await finishLogout().catch(() => {});
}
