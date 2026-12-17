'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { Apple, ChevronRight, Files, Flame, NotebookPen, Search, Settings as Gear, Wallet, X } from 'lucide-react';
import { firstOpenDay, monthOnly, monthStart, relativeDate, shortDate, toISO, today } from '@/lib/dates';
import { singular } from '@/lib/foodLine';
import { rupees, summarize } from '@/lib/money';
import { dateWords, TITLE, titleOf, useCalorieDays, useTransactions } from '@/lib/notes';
import { go, useRoute } from '@/lib/route';
import { useRows } from '@/lib/store';
import { useInstall } from '@/lib/ui';
import type { Note, NoteType } from '@/lib/types';
import { useConsistency } from './Consistency';
import { Credit, SyncBadge } from './PageFrame';
import { WhatsNew } from './Updates';

const ICON = { normal: NotebookPen, calorie: Apple, money: Wallet } as const;
const MOST_RESULTS = 40;

interface Item { key: string; type: NoteType; title: string; detail: string; figure?: string; line?: string; open: () => void }

const openOn = (type: 'calorie' | 'money', date: string) => {
  const earliest = type === 'money' ? monthStart(firstOpenDay()) : firstOpenDay();
  go(date >= earliest && date <= today()
    ? { open: type, date: date === today() ? undefined : date }
    : { open: type, analysis: true, date });
};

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
        key: 'calorie', type: 'calorie', title: TITLE.calorie(), detail: 'Calorie Tracking · Today',
        figure: `${(day?.total.cal ?? 0).toLocaleString('en-IN')} of ${target.toLocaleString('en-IN')} kcal`, open: () => go({ open: 'calorie' }),
      });
    }
    if (sources.some(s => s.kind === 'account')) {
      out.push({
        key: 'money', type: 'money', title: TITLE.money(now), detail: `Money Tracking · ${monthOnly(now)}`,
        figure: rupees(summarize(txs.filter(t => monthStart(t.date) === monthStart(now)), sources).net), open: () => go({ open: 'money' }),
      });
    }
    return out;
  }, [days, txs, sources, profile, now]);
}

/** Written notes, the latest touched first. */
const noteItems = (notes: Note[], words: string[]): Item[] => notes
  .filter(n => n.type === 'normal')
  .map(n => ({ n, text: `${titleOf(n)}\n${n.content}\nnormal note ${dateWords(n.date)}`.toLowerCase() }))
  .filter(({ text }) => words.every(w => text.includes(w)))
  .sort((a, b) => b.n.updatedAt.localeCompare(a.n.updatedAt))
  .map(({ n }) => ({
    key: n.id, type: 'normal', title: titleOf(n), detail: `Normal Note · ${relativeDate(toISO(new Date(n.updatedAt)))}`,
    line: excerpt(n, words), open: () => go({ note: n.id }),
  }));

/** The line of a note where the search matched, when its title doesn't already show it. */
function excerpt(note: Note, words: string[]): string | undefined {
  if (!words.length || titleOf(note).toLowerCase().includes(words[0])) return undefined;
  return note.content.split('\n').find(l => l.toLowerCase().includes(words[0]))?.trim().slice(0, 120);
}

/** What was eaten or spent, found by words or date, newest first. */
function useHistory(words: string[]): Item[] {
  const days = useCalorieDays();
  const supplements = useRows('supplements');
  const txs = useTransactions();
  const key = words.join(' ');
  return useMemo(() => {
    const q = key.split(' ').filter(Boolean);
    if (!q.length) return [];
    const hit = (text: string) => { const t = text.toLowerCase(); return q.every(w => t.includes(singular(w))); };
    const found: (Item & { date: string })[] = [];
    for (const d of days.values()) {
      if (d.date > today() || (!d.foods.length && !d.taken.length)) continue;
      const names = [...d.foods.map(f => f.text), ...d.taken.map(l => supplements.find(s => s.id === l.supplementId)?.name ?? '')];
      if (!hit(`${dateWords(d.date)}\n${names.join('\n')}`)) continue;
      found.push({
        key: d.date, date: d.date, type: 'calorie', title: shortDate(d.date), detail: 'Calorie Tracking',
        figure: `${d.total.cal.toLocaleString('en-IN')} kcal`,
        line: names.filter(n => q.some(w => n.toLowerCase().includes(singular(w)))).slice(0, 3).join(', ') || undefined,
        open: () => openOn('calorie', d.date),
      });
    }
    for (const t of txs) {
      if (hit(`${dateWords(t.date)}\n${t.description}`)) {
        found.push({
          key: t.id, date: t.date, type: 'money', title: t.description || 'Transaction', detail: `Money Tracking · ${shortDate(t.date)}`,
          figure: `${t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}${rupees(t.amount)}`, open: () => openOn('money', t.date),
        });
      }
    }
    return found.sort((a, b) => b.date.localeCompare(a.date));
  }, [days, supplements, txs, key]);
}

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
  const words = useDeferredValue(query).toLowerCase().split(/\s+/).filter(Boolean);
  const history = useHistory(words);

  const written = noteItems(notes, words);
  const items = tab === 'normal' ? written
    : words.length ? [...trackers.filter(t => words.every(w => `${t.title} ${t.detail}`.toLowerCase().includes(w))), ...written, ...history]
    : [...trackers, ...written];
  const shown = items.slice(0, MOST_RESULTS);
  const normalCount = notes.filter(n => n.type === 'normal').length;
  const figure = (type: NoteType) => trackers.find(t => t.type === type)?.figure?.replace(/ of .*/, ' kcal');
  const cards = [
    { label: 'All Notes', icon: Files, figure: String(normalCount + trackers.length), current: tab === 'all', open: () => go({ tab: 'all' }, { replace: true }) },
    { label: 'Normal', icon: NotebookPen, figure: String(normalCount), current: tab === 'normal', open: () => go({ tab: 'normal' }, { replace: true }) },
    { label: 'Calories', icon: Apple, wide: figure('calorie'), run: foodRun, open: () => go({ open: 'calorie' }) },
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

        <label className="card mt-4 flex items-center pl-3 focus-within:outline focus-within:outline-2 focus-within:outline-good">
          <Search size={18} className="shrink-0 text-muted" aria-hidden />
          <input
            type="text" inputMode="search" enterKeyHint="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Search notes, food or a date" aria-label="Search notes"
            className="quiet h-11 w-full min-w-0 bg-transparent px-3 outline-none"
          />
          {query && <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery('')}><X size={18} /></button>}
        </label>

        <h2 className="mt-6 border-t border-line pt-5 text-lg font-medium">{words.length ? 'Search results' : tab === 'normal' ? 'Normal Notes' : 'Your Notes'}</h2>
        <ul>
          {shown.map((it, i) => {
            const Icon = ICON[it.type];
            return (
              <li key={it.key} className="rise border-b border-line" style={{ '--i': i } as React.CSSProperties}>
                <button onClick={it.open} className="flex min-h-[4.75rem] w-full items-center gap-3 py-3 text-left sm:gap-4">
                  <Icon size={19} strokeWidth={1.75} className="ml-1.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-base font-medium leading-snug sm:text-[17px]">{it.title}</span>
                    <span className="mt-0.5 block text-sm text-muted">{it.detail}</span>
                    {it.figure && <span className="block text-sm tabular-nums sm:hidden">{it.figure}</span>}
                    {it.line && <span className="line-clamp-2 text-sm text-muted">{it.line}</span>}
                  </span>
                  {it.figure && <span className="hidden shrink-0 text-sm tabular-nums text-muted sm:block">{it.figure}</span>}
                  <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {items.length > shown.length && <p className="py-4 text-sm text-muted">Showing the first {MOST_RESULTS} of {items.length}. Add a word to narrow it down.</p>}
        {items.length === 0 && (
          <p className="py-8 text-muted">
            {words.length ? `Nothing matches “${query.trim()}”.` : tab === 'normal' ? 'No normal notes yet.' : 'Nothing here yet. Create your first note below.'}
          </p>
        )}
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
