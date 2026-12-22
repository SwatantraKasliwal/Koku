import { api, HttpError } from './api.ts';

// The 22:30 reminder on this device: Web Push, as in Thali, with the device's time zone.

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function pushOn(): Promise<boolean> {
  const reg = await registration();
  return Boolean(reg && Notification.permission === 'granted' && (await reg.pushManager.getSubscription()));
}

/** Asks permission, subscribes, and tells the server. Throws Error(message for the user). */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error('This browser can’t show notifications. On iPhone, add Koku to the Home Screen first.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied' ? 'Notifications are blocked. Allow them in your browser’s site settings.' : 'Notifications were not allowed.');
  }
  let key: string;
  try {
    ({ key } = await api<{ key: string }>('/push/key'));
  } catch (err) {
    throw new Error(err instanceof HttpError ? 'Reminders aren’t set up on the server yet.' : 'You are offline. Connect and try again.');
  }
  const reg = await navigator.serviceWorker.ready;
  let sub: PushSubscription;
  try {
    sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  } catch (err) {
    console.error('[push] subscribe', err);
    throw new Error('This browser could not sign up for notifications. Check that notifications are allowed for Koku, then try again.');
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    await api('/push/subscribe', { body: { subscription: sub.toJSON(), tz } });
  } catch (err) {
    await sub.unsubscribe().catch(() => {});
    throw new Error(err instanceof HttpError ? err.message : 'You are offline. Connect and try again.');
  }
}

export async function disablePush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await api('/push/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/** The device moved time zone, or the server forgot it: subscribe again, quietly. */
export async function refreshPush(): Promise<void> {
  if (!(await pushOn())) return;
  await enablePush().catch(() => {});
}
