'use client';

import { useCallback, useEffect, useState } from 'react';
import { signOut, unlocked } from '@/lib/auth';
import { passphraseProblem, type KeyBlob } from '@/lib/crypto';
import { prepareVault, saveVault, unlock, vaultInfo } from '@/lib/vault';
import { APP_NAME } from '@/lib/version';
import type { User } from '@/lib/types';
import { Mark } from './Splash';
import { Field } from './ui';

type Step =
  | { s: 'loading' }
  | { s: 'offline' }
  | { s: 'choose' }
  | { s: 'save'; key: CryptoKey; blob: KeyBlob; recoveryKey: string }
  | { s: 'unlock'; blob: KeyBlob; note?: string };

/**
 * Locks the notebook until this device holds the account's data key. The first device
 * makes it (passphrase + recovery key); every other device unlocks it once.
 */
export default function Vault({ user }: { user: User }) {
  const [step, setStep] = useState<Step>({ s: 'loading' });
  const load = useCallback(async (note?: string) => {
    setStep({ s: 'loading' });
    try {
      const { key } = await vaultInfo();
      setStep(key ? { s: 'unlock', blob: key, note } : { s: 'choose' });
    } catch {
      setStep({ s: 'offline' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <div className="card p-6">
        <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><Mark size={30} />{APP_NAME}</h1>
        <div className="mt-5">
          {step.s === 'loading' && <p role="status" className="text-muted">Checking your account…</p>}
          {step.s === 'offline' && (
            <>
              <p>Connect to the internet once to unlock your notebook on this device.</p>
              <button className="btn-main mt-4 w-full" onClick={() => void load()}>Try again</button>
            </>
          )}
          {step.s === 'choose' && <Choose onMade={v => setStep({ s: 'save', ...v })} />}
          {step.s === 'save' && (
            <SaveRecovery recoveryKey={step.recoveryKey} onDone={async () => {
              if (await saveVault(step.blob)) return unlocked(user, step.key);
              // Another device set up encryption a moment ago: its key is the one to use.
              await load('Encryption was just set up on another device. Unlock with that passphrase.');
            }} />
          )}
          {step.s === 'unlock' && <Unlock user={user} blob={step.blob} note={step.note} />}
        </div>
        <p className="mt-6 text-sm text-muted">
          Signed in as {user.email}.{' '}
          <button className="underline" onClick={() => void signOut(user)}>Sign out</button>
        </p>
      </div>
    </main>
  );
}

function Choose({ onMade }: { onMade: (v: { key: CryptoKey; blob: KeyBlob; recoveryKey: string }) => void }) {
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passphraseProblem(pass) ?? (pass !== again ? 'The two passphrases are different.' : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      onMade(await prepareVault(pass));
    } catch (err) {
      console.error('[vault] setup', err);
      setError('This browser could not create a key. Update it and try again.');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Lock your notebook</h2>
        <p className="mt-1 text-sm text-muted">
          Everything you write is encrypted on this device before it is sent. Only your passphrase can open it:
          not the server, not the people who run it. Nobody can reset it for you.
        </p>
      </div>
      <Field label="Passphrase" hint="At least 10 characters. A short sentence works well.">
        <input className="field" type="password" autoComplete="new-password" autoFocus value={pass}
          onChange={e => setPass(e.target.value)} />
      </Field>
      <Field label="Type it again, to be sure">
        <input className="field" type="password" autoComplete="new-password" value={again} aria-describedby="pass-match"
          onChange={e => setAgain(e.target.value)} />
      </Field>
      <Match id="pass-match" a={pass} b={again} />
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <button className="btn-main w-full" disabled={busy || !pass || pass !== again}>{busy ? 'Making your key…' : 'Continue'}</button>
    </form>
  );
}

/** Live check that the passphrase was typed the same both times. */
export function Match({ id, a, b }: { id: string; a: string; b: string }) {
  if (!b) return <p id={id} className="-mt-2 text-sm text-muted">Type the same passphrase twice.</p>;
  return a === b
    ? <p id={id} className="-mt-2 text-sm text-good">✓ Both passphrases match</p>
    : <p id={id} className="-mt-2 text-sm text-bad">{a.startsWith(b) ? 'Keep typing…' : 'These don’t match yet'}</p>;
}

function SaveRecovery({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => Promise<void> }) {
  const [kept, setKept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(recoveryKey); setCopied(true); } catch { setCopied(false); }
  };
  const download = () => {
    const text = `${APP_NAME} recovery key\n\n${recoveryKey}\n\nOpens your notebook if you forget your passphrase. Keep it somewhere safe and private.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${APP_NAME.toLowerCase()}-recovery-key.txt` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDone();
    } catch (err) {
      console.error('[vault] save', err);
      setError('Could not save. Check your connection and try again.');
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Save your recovery key</h2>
        <p className="mt-1 text-sm text-muted">
          If you forget your passphrase, this is the only other way in. Without both, your notes cannot be recovered by anyone.
        </p>
      </div>
      <p className="select-all rounded-xl border border-line bg-raised p-4 text-center font-mono text-lg tracking-wider" data-recovery>
        {recoveryKey}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-soft" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button className="btn-soft" type="button" onClick={download}>Download</button>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4" checked={kept} onChange={e => setKept(e.target.checked)} />
        I have saved my recovery key somewhere safe.
      </label>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <button className="btn-main w-full" disabled={!kept || busy} onClick={finish}>{busy ? 'Saving…' : 'Open my notebook'}</button>
    </div>
  );
}

function Unlock({ user, blob, note }: { user: User; blob: KeyBlob; note?: string }) {
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const key = await unlock(blob, secret, mode);
      if (!key) {
        setError(mode === 'passphrase' ? 'Wrong passphrase.' : 'That recovery key does not match.');
        setBusy(false);
        return;
      }
      await unlocked(user, key);
    } catch (err) {
      console.error('[vault] unlock', err);
      setError('Could not unlock on this device. Try again.');
      setBusy(false);
    }
  };
  const recovery = mode === 'recovery';
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Unlock your notebook</h2>
        <p className="mt-1 text-sm text-muted">
          {note ?? 'Your notes are encrypted. Enter your passphrase once and this device will remember it until you sign out.'}
        </p>
      </div>
      <Field label={recovery ? 'Recovery key' : 'Passphrase'}>
        <input key={mode} className="field" type={recovery ? 'text' : 'password'} autoFocus value={secret}
          autoComplete={recovery ? 'off' : 'current-password'} spellCheck={false}
          placeholder={recovery ? 'XXXX-XXXX-…' : undefined}
          onChange={e => setSecret(e.target.value)} />
      </Field>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <button className="btn-main w-full" disabled={busy || !secret.trim()}>{busy ? 'Unlocking…' : 'Unlock'}</button>
      <button type="button" className="text-sm text-muted underline"
        onClick={() => { setMode(recovery ? 'passphrase' : 'recovery'); setSecret(''); setError(null); }}>
        {recovery ? 'Use my passphrase' : 'Forgot it? Use the recovery key'}
      </button>
    </form>
  );
}
