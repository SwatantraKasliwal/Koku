'use client';

import { useState } from 'react';
import { passphraseProblem } from '@/lib/crypto';
import { newPassphrase, newRecovery } from '@/lib/vault';
import { showToast } from '@/lib/ui';
import { Field, Sheet } from './ui';
import { Match } from './Vault';

/** Settings: what is encrypted, and changing the passphrase or the recovery key. */
export default function Encryption() {
  const [open, setOpen] = useState<null | 'passphrase' | 'recovery'>(null);
  return (
    <>
      <p className="text-sm text-muted">
        Your notes are end-to-end encrypted. They are locked on this device before they are sent, and only your passphrase
        or recovery key can open them. The server stores them but cannot read them.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-soft" onClick={() => setOpen('passphrase')}>Change passphrase</button>
        <button className="btn-soft" onClick={() => setOpen('recovery')}>New recovery key</button>
      </div>
      {open === 'passphrase' && <ChangePassphrase onClose={() => setOpen(null)} />}
      {open === 'recovery' && <NewRecovery onClose={() => setOpen(null)} />}
    </>
  );
}

function ChangePassphrase({ onClose }: { onClose: () => void }) {
  const [proof, setProof] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passphraseProblem(next) ?? (next !== again ? 'The two new passphrases are different.' : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await newPassphrase(proof, next);
      showToast('Passphrase changed');
      onClose();
    } catch (err) {
      setError(err instanceof TypeError ? 'You are offline. Connect and try again.' : (err as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet title="Change passphrase" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 pt-2">
        <Field label="Current passphrase or recovery key">
          <input className="field" type="password" autoComplete="current-password" data-autofocus value={proof} onChange={e => setProof(e.target.value)} />
        </Field>
        <Field label="New passphrase" hint="At least 10 characters.">
          <input className="field" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
        </Field>
        <Field label="Type it again, to be sure">
          <input className="field" type="password" autoComplete="new-password" value={again} aria-describedby="new-match" onChange={e => setAgain(e.target.value)} />
        </Field>
        <Match id="new-match" a={next} b={again} />
        <p className="text-sm text-muted">Devices already unlocked stay unlocked. Your recovery key keeps working.</p>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <button className="btn-main w-full" disabled={busy || !proof || !next || next !== again}>{busy ? 'Changing…' : 'Change passphrase'}</button>
      </form>
    </Sheet>
  );
}

function NewRecovery({ onClose }: { onClose: () => void }) {
  const [pass, setPass] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setKey(await newRecovery(pass));
    } catch (err) {
      setError(err instanceof TypeError ? 'You are offline. Connect and try again.' : (err as Error).message);
    }
    setBusy(false);
  };
  return (
    <Sheet title="New recovery key" onClose={onClose}>
      {key ? (
        <div className="space-y-4 pt-2">
          <p className="text-sm text-muted">Your old recovery key no longer works. Save this one somewhere safe.</p>
          <p className="select-all rounded-xl border border-line bg-raised p-4 text-center font-mono text-lg tracking-wider">{key}</p>
          <div className="flex gap-2">
            <button className="btn-soft flex-1" onClick={() => { navigator.clipboard.writeText(key).then(() => showToast('Copied'), () => {}); }}>Copy</button>
            <button className="btn-main flex-1" onClick={onClose}>I have saved it</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 pt-2">
          <p className="text-sm text-muted">Makes a recovery key and stops the old one from working.</p>
          <Field label="Passphrase">
            <input className="field" type="password" autoComplete="current-password" data-autofocus value={pass} onChange={e => setPass(e.target.value)} />
          </Field>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <button className="btn-main w-full" disabled={busy || !pass}>{busy ? 'Making…' : 'Make a recovery key'}</button>
        </form>
      )}
    </Sheet>
  );
}
