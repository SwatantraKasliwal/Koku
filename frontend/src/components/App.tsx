'use client';

import { useEffect } from 'react';
import { startAuth, useAuth } from '@/lib/auth';
import { useMissingDetails, usePendingLookups } from '@/lib/foodSearch';
import { openDay, today } from '@/lib/dates';
import { useRoute } from '@/lib/route';
import { syncNow, useRows, useStatus } from '@/lib/store';
import { applyAppearance } from '@/lib/appearance';
import type { User } from '@/lib/types';
import Login from './Login';
import Home from './Home';
import SearchPage from './Search';
import Settings from './Settings';
import NormalNote from './NormalNote';
import CaloriePage from './CaloriePage';
import MoneyPage from './MoneyPage';
import CalorieAnalysis from './CalorieAnalysis';
import MoneyAnalysis from './MoneyAnalysis';
import MoneySetup from './MoneySetup';
import NutritionSetup from './NutritionSetup';
import { PageFrame } from './PageFrame';
import Rhythm from './Rhythm';
import Vault from './Vault';
import TonightWriter from './TonightWriter';
import { BillReminder } from './Cards';
import Splash from './Splash';
import { UpdatePopup } from './Updates';
import { ToastHost } from './ui';

function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const handOver = async () => {
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType('resource').map(r => r.name)
        .filter(u => u.startsWith(`${location.origin}/_next/static/`));
      reg.active?.postMessage({ type: 'cache', urls: [...new Set(urls)] });
    };
    const run = () => { document.fonts.ready.then(handOver).catch(err => console.error('[sw]', err)); };
    if (document.readyState === 'complete') { run(); return; }
    window.addEventListener('load', run);
    return () => window.removeEventListener('load', run);
  }, []);
}

export default function App({ googleClientId }: { googleClientId: string }) {
  const auth = useAuth();
  const status = useStatus();
  useServiceWorker();
  useEffect(() => {
    void startAuth();
    const system = matchMedia('(prefers-color-scheme: dark)');
    system.addEventListener('change', applyAppearance);
    // A shuffled look changes with the day, also in an app left open overnight.
    applyAppearance();
    const daily = setInterval(applyAppearance, 60_000);
    document.addEventListener('visibilitychange', applyAppearance);
    // The on-screen keyboard shrinks the page: keep the field being typed in on screen.
    const onResize = () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement) el.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('resize', onResize);
    return () => {
      system.removeEventListener('change', applyAppearance);
      clearInterval(daily);
      document.removeEventListener('visibilitychange', applyAppearance);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <>
      {auth.phase === 'signed-out' && <Login clientId={googleClientId} expired={auth.expired} />}
      {auth.phase === 'locked' && <Vault user={auth.user} />}
      {auth.phase === 'signed-in' && <><Notebook user={auth.user} /><BillReminder userId={auth.user.id} />{status.loaded && <TonightWriter />}</>}
      <UpdatePopup />
      <Splash ready={auth.phase === 'signed-out' || auth.phase === 'locked' || (auth.phase === 'signed-in' && status.loaded) || status.state === 'offline' || status.state === 'error'} />
      <ToastHost />
    </>
  );
}

function Notebook({ user }: { user: User }) {
  const route = useRoute();
  const notes = useRows('notes');
  const status = useStatus();
  usePendingLookups();
  useMissingDetails();

  const view = route.settings ? 'settings' : route.search ? 'search' : route.rhythm ? `rhythm ${route.rhythm}` : route.note ?? (route.open ? `${route.open}${route.analysis ? ' analysis' : ''}` : 'home');
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  // Until the first pull lands, "no profile" might just mean "not downloaded yet".
  if (!status.loaded) {
    const stuck = status.state === 'offline' || status.state === 'error';
    return (
      <main className="wrap flex min-h-dvh flex-col items-center justify-center gap-4 text-center">
        <p role="status" className="text-muted">
          {stuck ? 'Your notes could not be loaded. Check your connection.' : 'Loading your notes…'}
        </p>
        {stuck && <button className="btn-soft" onClick={() => void syncNow()}>Try again</button>}
      </main>
    );
  }

  if (route.settings) return <Settings user={user} />;
  if (route.search) return <SearchPage />;
  if (route.rhythm) return <Rhythm view={route.rhythm} date={route.date} />;
  // Links to a tracker's own note lead to its section.
  const note = route.note ? notes.find(n => n.id === route.note) : undefined;
  const tracker = note ? note.type : route.open;
  if (tracker === 'calorie' || tracker === 'money') {
    return <Tracker type={tracker} date={route.date ?? (note?.type === 'calorie' ? note.date : undefined)} analysis={route.analysis} userId={user.id} />;
  }
  if (route.note) {
    if (note || route.open === 'normal') return <NormalNote key={route.note} id={route.note} note={note} />;
    return (
      <PageFrame><p className="wrap py-10 text-muted">This note has been deleted.</p></PageFrame>
    );
  }
  return <Home />;
}

/** Setup the first time, then always the same section, on today unless another day was picked. */
function Tracker({ type, date, analysis, userId }: { type: 'calorie' | 'money'; date?: string; analysis?: boolean; userId: string }) {
  const hasProfile = useRows('nutrition_profiles').length > 0;
  const hasAccount = useRows('money_sources').some(s => s.kind === 'account');
  if (type === 'calorie' ? !hasProfile : !hasAccount) {
    return (
      <PageFrame>
        <div className="wrap pb-10">{type === 'calorie' ? <NutritionSetup userId={userId} /> : <MoneySetup />}</div>
      </PageFrame>
    );
  }
  if (analysis) {
    // Any past day may be looked at; only the last seven can be opened and changed.
    const day = date && date < today() ? date : today();
    return type === 'calorie' ? <CalorieAnalysis key={day} date={day} /> : <MoneyAnalysis key={day} date={day} />;
  }
  return type === 'calorie' ? <CaloriePage date={openDay(date)} /> : <MoneyPage date={openDay(date)} />;
}
