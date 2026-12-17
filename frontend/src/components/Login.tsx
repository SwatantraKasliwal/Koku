'use client';

import { Credit } from './PageFrame';
import { Mark } from './Splash';
import { APP_NAME, APP_VERSION } from '@/lib/version';
import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithGoogle } from '@/lib/auth';
import type { User } from '@/lib/types';

interface GoogleId {
  initialize(o: { client_id: string; callback: (r: { credential?: string }) => void }): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
}

/** Google Identity Services button, as in Thali. */
function GoogleButton({ clientId, onCredential, onError }: {
  clientId: string; onCredential: (c: string) => void; onError: (m: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const init = () => {
      const id = (window as unknown as { google?: { accounts: { id: GoogleId } } }).google?.accounts.id;
      if (!id || !ref.current) return;
      id.initialize({ client_id: clientId, callback: r => { if (r.credential) onCredential(r.credential); } });
      id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 280, text: 'continue_with', shape: 'rectangular' });
    };
    if ((window as { google?: unknown }).google) { init(); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = init;
    s.onerror = () => onError('Google sign-in could not load. Check your connection and reload.');
    document.body.appendChild(s);
    return () => { s.onload = s.onerror = null; };
  }, [clientId, onCredential, onError]);
  // Google draws the button in an iframe with a white backing in dark mode unless told.
  return <div ref={ref} className="min-h-[44px]" style={{ colorScheme: 'light' }} />;
}

export default function Login({ clientId, expired }: { clientId: string; expired?: User }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onCredential = useCallback(async (credential: string) => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle(credential);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center">
      <div className="paper py-6">
        <div className="ruled min-h-[4rem]"><span className="gutter" /><h1 className="flex items-center gap-3 px-4 text-3xl font-semibold tracking-tight"><Mark size={34} />{APP_NAME}</h1></div>
        {['Write everyday notes', 'Track calories and macros', 'Track income and expenses'].map((t, i) => (
          <div key={t} className="ruled rise" style={{ '--i': i * 3 + 3 } as React.CSSProperties}><span className="gutter" /><p className="px-4 text-muted">{t}</p></div>
        ))}
        <div className="flex pt-8">
          <span className="gutter" />
          <div className="px-4">
            {expired && (
              <p className="mb-4">
                Your session ended. Sign in again as {expired.email} to continue; anything unsynced is still saved on this device.
              </p>
            )}
            {clientId
              ? <GoogleButton clientId={clientId} onCredential={onCredential} onError={setError} />
              : <p className="text-bad">Google sign-in is not set up: GOOGLE_CLIENT_ID is missing on the server.</p>}
            <p role="status" className="mt-3 min-h-[1.5rem] text-sm text-muted">{busy && 'Signing in…'}</p>
            {error && <p role="alert" className="text-sm text-bad">{error}</p>}
            <p className="pt-4 text-[13px] text-muted">v{APP_VERSION}</p>
            <Credit />
          </div>
        </div>
      </div>
    </main>
  );
}
