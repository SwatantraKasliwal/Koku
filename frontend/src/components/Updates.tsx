'use client';

import { useEffect, useState } from 'react';
import { flush } from '@/lib/store';
import { useWhenIdle } from '@/lib/ui';
import { checkForUpdate, useUpdate, watchForUpdates } from '@/lib/update';
import { APP_NAME, APP_VERSION, RELEASES } from '@/lib/version';
import { Sheet } from './ui';

const SEEN_KEY = 'notepad_seen_version';

export async function updateNow() {
  await flush();
  location.reload();
}

/** Offers a newer release once, when the user's hands are free. Settings keeps offering it. */
export function UpdatePopup() {
  const update = useUpdate();
  const [shown, setShown] = useState<string | null>(null);
  const [later, setLater] = useState<string | null>(null);
  useEffect(() => watchForUpdates(), []);

  const whenIdle = useWhenIdle();
  const build = update?.build;
  useEffect(() => {
    if (build && build !== later) return whenIdle(() => setShown(build));
  }, [build, later, whenIdle]);

  if (!update || shown !== build || later === build) return null;
  const close = () => setLater(update.build);
  return (
    <Sheet title="Update available" onClose={close}>
      <p className="pb-5 text-muted">
        {update.version === APP_VERSION ? `A fix for version ${APP_VERSION} is ready.` : `Version ${update.version} is ready. This is ${APP_VERSION}.`}
        {' '}Everything written so far is kept.
      </p>
      <div className="flex gap-3">
        <button className="btn-soft" onClick={close}>Later</button>
        <button className="btn-main flex-1" onClick={() => void updateNow()}>Update now</button>
      </div>
    </Sheet>
  );
}

export function ReleaseNotes({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title={`What’s new in v${APP_VERSION}`} onClose={onClose}>
      <ul className="list-disc space-y-2 pb-5 pl-5 pt-1 marker:text-good">{RELEASES[0].notes.map(n => <li key={n}>{n}</li>)}</ul>
      <button className="btn-main w-full" onClick={onClose}>Got it</button>
    </Sheet>
  );
}

/** The release notes, once per device after each new version. */
export function WhatsNew() {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(SEEN_KEY) !== APP_VERSION; } catch { return false; }
  });
  if (!open) return null;
  return <ReleaseNotes onClose={() => { setOpen(false); try { localStorage.setItem(SEEN_KEY, APP_VERSION); } catch { /* shown again next time */ } }} />;
}

/** Settings: the running version, and the update if there is one. */
export function AboutVersion() {
  const update = useUpdate();
  const [answer, setAnswer] = useState('');
  const [notes, setNotes] = useState(false);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p>{APP_NAME} v{APP_VERSION}
          <span role="status" className="block text-sm text-muted">{update ? (update.version === APP_VERSION ? 'A fix is ready.' : `Version ${update.version} is ready.`) : answer}</span>
        </p>
        {update
          ? <button className="btn-main shrink-0" onClick={() => void updateNow()}>Update now</button>
          : <button className="btn-soft shrink-0" onClick={async () => { setAnswer('Checking…'); setAnswer(await checkForUpdate() ? 'This is the latest version.' : 'Could not check. Try again when online.'); }}>Check for update</button>}
      </div>
      <button className="-ml-1 mt-1 min-h-[44px] px-1 text-[15px] font-medium text-good" onClick={() => setNotes(true)}>What’s new</button>
      {notes && <ReleaseNotes onClose={() => setNotes(false)} />}
    </>
  );
}
