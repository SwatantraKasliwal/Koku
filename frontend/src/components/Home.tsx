'use client';

import { useMemo, useState } from 'react';
import { Apple, ChevronRight, Files, Flame, NotebookPen, Settings as Gear, Wallet } from 'lucide-react';
import { monthOnly, monthStart, relativeDate, toISO, today } from '@/lib/dates';
import { rupees, summarize } from '@/lib/money';
import { TITLE, titleOf, useCalorieDays, useTransactions } from '@/lib/notes';
import { go, useRoute } from '@/lib/route';
import { useRows } from '@/lib/store';
import { useInstall } from '@/lib/ui';
import type { Note } from '@/lib/types';
import { useConsistency } from './Consistency';
import { Credit, SyncBadge } from './PageFrame';
import { ItemRow, Results, SearchBox, type Item } from './Search';
import { WhatsNew } from './Updates';

/** The two trackers, one row each, showing where they stand now. */
function useTrackers(): Item[] {
  const days = useCalorieDays();
  const txs = useTransactions();
  const sources = useRows('money_sources');
  const profile = useRows('nutrition_profiles')[0];
  const now = today();
  return useMemo(() => {
    const out: Item[] = [];
    if (profile) {
      const day = days.get(now);
      const target = day?.targets?.cal ?? profile.calTarget;
      out.push({
        key: 'calorie', area: 'food', title: TITLE.calorie(), detail: 'Calorie Tracking · Today',
        figure: `${(day?.total.cal ?? 0).toLocaleString('en-IN')} of ${target.toLocaleString('en-IN')} kcal`, open: () => go({ open: 'calorie' }),
      });
    }
    if (sources.some(s => s.kind === 'account')) {
      out.push({
        key: 'money', area: 'money', title: TITLE.money(now), detail: `Money Tracking · ${monthOnly(now)}`,
        figure: rupees(summarize(txs.filter(t => monthStart(t.date) === monthStart(now)), sources).net), open: () => go({ open: 'money' }),
      });
    }
    return out;
  }, [days, txs, sources, profile, now]);
}

/** Written notes, the latest touched first. */
const noteItems = (notes: Note[]): Item[] => notes
  .filter(n => n.type === 'normal')
  .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  .map(n => ({ key: n.id, area: 'notes', title: titleOf(n), detail: `Normal Note · ${relativeDate(toISO(new Date(n.updatedAt)))}`, open: () => go({ note: n.id }) }));

/** Days tracked in a row: a flame and a number, quiet until the run begins. */
function Streak({ days }: { days: number }) {
  return (
    <span className={`flex shrink-0 items-center gap-1 text-sm font-medium tabular-nums ${days ? 'text-good' : 'text-muted'}`}>
      <Flame size={15} strokeWidth={2} aria-hidden />
      <span aria-hidden>{days}<span className="hidden sm:inline">{days === 1 ? ' day' : ' days'}</span></span>
      <span className="sr-only">{days === 1 ? '1 day in a row' : `${days} days in a row`}</span>
    </span>
  );
}

export default function Home() {
  const { tab } = useRoute();
  const notes = useRows('notes');
  const trackers = useTrackers();
  const foodRun = useConsistency('calorie').run.current;
  const moneyRun = useConsistency('money').run.current;
  const install = useInstall();
  const [query, setQuery] = useState('');
  const asking = query.trim() !== '';
  const items = tab === 'normal' ? noteItems(notes) : [...trackers, ...noteItems(notes)];
  const normalCount = notes.filter(n => n.type === 'normal').length;
  const figure = (area: Item['area']) => trackers.find(t => t.area === area)?.figure?.replace(/ of .*/, ' kcal');
  const cards = [
    { label: 'All Notes', icon: Files, figure: String(normalCount + trackers.length), current: tab === 'all', open: () => go({ tab: 'all' }, { replace: true }) },
    { label: 'Normal', icon: NotebookPen, figure: String(normalCount), current: tab === 'normal', open: () => go({ tab: 'normal' }, { replace: true }) },
    { label: 'Calories', icon: Apple, wide: figure('food'), run: foodRun, open: () => go({ open: 'calorie' }) },
    { label: 'Money', icon: Wallet, wide: figure('money'), run: moneyRun, open: () => go({ open: 'money' }) },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="page wrap flex-1 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">My Notes</h1>
            <p className="mt-0.5 text-sm text-muted">Your personal workspace</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            {install && (
              <button onClick={install} className="min-h-[32px] rounded-full bg-good-soft px-3 text-sm font-medium text-good">Install</button>
            )}
            <SyncBadge />
            <button className="icon-btn -mr-3" aria-label="Settings" onClick={() => go({ settings: true })}><Gear size={20} /></button>
          </div>
        </header>

        <nav aria-label="Note types" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {cards.map(({ label, icon: Icon, figure: count, wide, run, current, open }) => (
            <button
              key={label} aria-current={current ? 'page' : undefined} onClick={open}
              className={`relative flex min-h-[3.25rem] items-center gap-2 card px-2.5 text-left sm:flex-col sm:items-start sm:gap-0 sm:p-3 ${current ? 'card-on' : ''}`}
            >
              <Icon size={19} strokeWidth={1.75} className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 text-sm font-medium sm:mt-2.5 sm:text-lg">{label}</span>
              {count !== undefined
                ? <span className="text-lg font-medium tabular-nums sm:mt-1 sm:text-2xl">{count}</span>
                : <>
                    {wide && <span className="sm:absolute sm:right-3 sm:top-3"><Streak days={run ?? 0} /></span>}
                    <ChevronRight size={17} className="shrink-0 text-muted sm:hidden" aria-hidden />
                    <span className="hidden font-medium tabular-nums sm:mt-1 sm:block sm:text-lg sm:leading-8">{wide ?? 'Set up'}</span>
                  </>}
            </button>
          ))}
        </nav>

        <div className="mt-4"><SearchBox value={query} onChange={setQuery} /></div>

        <h2 className="mb-1 mt-6 border-t border-line pt-5 text-lg font-medium">{asking ? 'Search results' : tab === 'normal' ? 'Normal Notes' : 'Your Notes'}</h2>
        {asking ? <div className="pt-2"><Results query={query} /></div> : <ul>{items.map((it, i) => <ItemRow key={it.key} item={it} index={i} />)}</ul>}
        {!asking && items.length === 0 && <p className="py-8 text-muted">{tab === 'normal' ? 'No normal notes yet.' : 'Nothing here yet. Create your first note below.'}</p>}
      </main>
      <Credit className="wrap pb-2 text-center" />

      <section aria-labelledby="create" className="pinned glass-up sticky bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        <div className="wrap">
          <div className="card px-3 pb-1.5 pt-3">
            <h2 id="create" className="font-medium">Create a new note</h2>
            <div className="mt-1 grid grid-cols-3">
              {([
                ['Normal', NotebookPen, () => go({ note: crypto.randomUUID(), open: 'normal' })],
                ['Calories', Apple, () => go({ open: 'calorie' })],
                ['Money', Wallet, () => go({ open: 'money' })],
              ] as const).map(([label, Icon, onClick]) => (
                <button key={label} onClick={onClick} className="flex min-h-[3.75rem] flex-col items-center justify-center gap-1 rounded-lg text-sm font-medium hover:bg-raised">
                  <Icon size={21} strokeWidth={1.75} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
      <WhatsNew />
    </div>
  );
}
