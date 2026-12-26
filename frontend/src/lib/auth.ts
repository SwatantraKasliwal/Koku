import { useSyncExternalStore } from 'react';
import { api, hasSession, HttpError } from './api.ts';
import { loadKey, saveKey } from './idb.ts';
import { closeStore, eraseStore, openStore } from './store.ts';
import { finishLegacy } from './vault.ts';
import { disablePush } from './push.ts';
import { clearTonight } from './tonight.ts';
import { forgetDetails } from './foodDetails.ts';
import type { User } from './types.ts';

/**
 * Who is signed in. Remembered on the device so the notebook opens without a
 * connection; the server is still asked on every sync.
 */
export type Auth =
  | { phase: 'starting' }
  | { phase: 'signed-out'; expired?: User }   // expired: their notebook is still on this device
  | { phase: 'locked'; user: User }           // signed in, but this device has no data key yet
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
  const key = await loadKey(user.id).catch(() => null);
  if (!key) return set({ phase: 'locked', user });
  await open(user, key);
}

async function open(user: User, key: CryptoKey) {
  await openStore(user.id, () => {
    // The session ended. Unsent changes stay on the device until the same person
    // signs in again, so nothing written is lost.
    set({ phase: 'signed-out', expired: user });
    closeStore();
  }, key, () => {
    // The account was deleted on the server (unused too long): so goes this device's copy.
    void Promise.all([eraseStore(user.id), clearTonight().catch(() => {})]).then(() => set({ phase: 'locked', user }));
  });
  set({ phase: 'signed-in', user });
  void finishLegacy();
}

/** The passphrase or recovery key opened the data key: keep it on this device and open the notebook. */
export async function unlocked(user: User, key: CryptoKey) {
  await saveKey(user.id, key);
  await open(user, key);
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
    // A notebook left here by another account, or by this one before it was deleted for
    // being unused, goes: it must never be read or synced into the account now signing in.
    const before = remembered();
    if (before && before.id !== user.id) {
      await eraseStore(before.id).catch(() => {});
      await clearTonight().catch(() => {});
    }
    await enter(user);
  } catch (err) {
    throw new Error(err instanceof HttpError ? err.message : 'Could not reach the server. Check your connection.');
  }
}

export async function signOut(user: User) {
  localStorage.setItem(LOGOUT_KEY, '1');
  localStorage.removeItem(USER_KEY);
  for (const k of Object.keys(localStorage)) if (k.startsWith('notepad_loans_skipped_')) localStorage.removeItem(k);
  forgetDetails();
  await disablePush().catch(() => {});
  await clearTonight().catch(() => {});
  await eraseStore(user.id);
  set({ phase: 'signed-out' });
  await finishLogout().catch(() => {});
}
