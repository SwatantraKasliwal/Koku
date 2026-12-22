'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { disablePush, enablePush, pushOn, pushSupported } from '@/lib/push';
import { showToast } from '@/lib/ui';

/** Settings: the 22:30 calorie and habit reminder, as a notification on this device and by email. */
export default function Reminders({ email }: { email: string }) {
  return (
    <div className="space-y-4">
      <PushReminder />
      <EmailReminder email={email} />
    </div>
  );
}

function EmailReminder({ email }: { email: string }) {
  const [prefs, setPrefs] = useState<{ daily: boolean; available: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ daily: boolean; available: boolean }>('/email/prefs').then(setPrefs, () => setError('Could not load this setting. Check your connection.'));
  }, []);
  if (prefs && !prefs.available) return null;
  const toggle = async () => {
    if (!prefs) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api<{ daily: boolean }>('/email/prefs', { body: { daily: !prefs.daily } });
      setPrefs({ ...prefs, daily: next.daily });
      showToast(next.daily ? 'Reminder emails on' : 'Reminder emails off');
    } catch {
      setError('Could not save. Check your connection and try again.');
    }
    setBusy(false);
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0">
          Email reminder at 10:30 pm
          <span className="block text-sm text-muted">
            To {email}, every night: what’s missing with a link straight to it, or a well done, and a thought for the day.
          </span>
        </p>
        <button className={prefs?.daily ? 'btn-soft shrink-0' : 'btn-main shrink-0'} disabled={busy || !prefs} onClick={toggle}
          aria-pressed={prefs?.daily ?? false} aria-label="Email reminder">
          {busy ? '…' : prefs?.daily ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
    </div>
  );
}

function PushReminder() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { pushOn().then(setOn, () => setOn(false)); }, []);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (on) { await disablePush(); setOn(false); showToast('Reminders off on this device'); }
      else { await enablePush(); setOn(true); showToast('Reminder set for 10:30 pm'); }
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0">
          Notification at 10:30 pm
          <span className="block text-sm text-muted">
            Every night: what’s still open today, or a well done, with a fresh thought for the day. Written on this device, so your notes stay private.
          </span>
        </p>
        <button className={on ? 'btn-soft shrink-0' : 'btn-main shrink-0'} disabled={busy || on === null || !pushSupported()} onClick={toggle}
          aria-pressed={on ?? false} aria-label="Notification reminder">
          {busy ? '…' : on ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {!pushSupported() && <p className="mt-2 text-sm text-muted">This browser can’t show notifications. On iPhone, add Koku to the Home Screen first.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
    </div>
  );
}
