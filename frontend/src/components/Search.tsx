'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Apple, CalendarCheck, ChevronRight, NotebookPen, Search as Glass, Wallet, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { rupees } from '@/lib/money';
import { openOn, useCalorieDays, useTransactions } from '@/lib/notes';
import { go } from '@/lib/route';
import { buildIndex, queryWords, search, type Area, type Hit } from '@/lib/search';
import { useRows } from '@/lib/store';
import { owes } from './Loans';
import { PageFrame } from './PageFrame';

export const ICON = { notes: NotebookPen, food: Apple, money: Wallet, habits: CalendarCheck } as const;
const PAGE = 40;

export interface Item { key: string; area: Area | 'habits'; title: string; detail: string; figure?: string; lines?: string[]; open: () => void }

export function ItemRow({ item: it, index }: { item: Item; index: number }) {
  const Icon = ICON[it.area];
  return (
    <li className="rise border-b border-line" style={{ '--i': index } as React.CSSProperties}>
      <button onClick={it.open} className="flex min-h-[4.75rem] w-full items-center gap-3 py-3 text-left sm:gap-4">
        <Icon size={19} strokeWidth={1.75} className="ml-1.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-base font-medium leading-snug sm:text-[17px]">{it.title}</span>
          <span className="mt-0.5 block text-sm text-muted">{it.detail}</span>
          {it.figure && <span className="block text-sm tabular-nums sm:hidden">{it.figure}</span>}
          {it.lines?.map((l, i) => <span key={i} className="line-clamp-2 text-sm text-ink/80">{l}</span>)}
        </span>
        {it.figure && <span className="hidden shrink-0 text-sm tabular-nums text-muted sm:block">{it.figure}</span>}
        <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
      </button>
    </li>
  );
}

export function SearchBox({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);
  return (
    <label className="card flex items-center pl-3 focus-within:outline focus-within:outline-2 focus-within:outline-good">
      <Glass size={18} className="shrink-0 text-muted" aria-hidden />
      <input
        ref={input} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" value={value} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        placeholder="Search everything" aria-label="Search everything"
        className="quiet h-11 w-full min-w-0 bg-transparent px-3 outline-none"
      />
      {value && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => { onChange(''); input.current?.focus(); }}><X size={18} /></button>}
    </label>
  );
}

const openHit = (h: Hit) => () => (h.open.note ? go({ note: h.open.note }) : openOn(h.area === 'money' ? 'money' : 'calorie', h.open.day!));

/** What was found, with the figures it adds up to on top. */
export function Results({ query }: { query: string }) {
  const notes = useRows('notes');
  const sources = useRows('money_sources');
  const supplements = useRows('supplements');
  const weights = useRows('weight_logs');
  const days = useCalorieDays();
  const txs = useTransactions();
  const [area, setArea] = useState<Area | 'all'>('all');
  const [most, setMost] = useState(PAGE);
  // Typing comes first; the list follows.
  const asked = useDeferredValue(query);
  const index = useMemo(() => buildIndex({ notes, days, txs, sources, supplements, weights }), [notes, days, txs, sources, supplements, weights]);
  const found = useMemo(() => search(index, queryWords(asked), { txs, sources }), [index, asked, txs, sources]);
  useEffect(() => setMost(PAGE), [asked, area]);

  const total = found.hits.length;
  const now = area !== 'all' && found.counts[area] ? area : 'all';
  const list = now === 'all' ? found.hits : found.hits.filter(h => h.area === now);
  const facts = found.answers.length + found.people.length + found.cards.length > 0;
  const tabs = ([['all', 'All', total], ['money', 'Money', found.counts.money], ['food', 'Food', found.counts.food], ['notes', 'Notes', found.counts.notes]] as const).filter(([, , n]) => n > 0);

  return (
    <div>
      {facts && (
        <section aria-label="In short" className="card mb-4 px-3.5 py-3">
          {found.answers.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
              {found.answers.map(a => (
                <div key={a.label} className="min-w-0">
                  <dt className="text-[13px] text-muted">{a.label}</dt>
                  <dd className="text-[17px] font-medium leading-snug tabular-nums">{a.value}<span className="block text-[13px] font-normal text-muted">{a.detail}</span></dd>
                </div>
              ))}
            </dl>
          )}
          {(found.people.length > 0 || found.cards.length > 0) && (
            <ul className={`space-y-1 text-[15px] ${found.answers.length ? 'mt-2.5 border-t border-line pt-2.5' : ''}`}>
              {found.people.map(b => (
                <li key={b.person} className="flex justify-between gap-3"><span className="min-w-0">{b.person} <span className="text-muted">{owes(b)}</span></span><span className={`shrink-0 font-medium tabular-nums ${b.amount > 0 ? 'text-good' : 'text-bad'}`}>{rupees(Math.abs(b.amount))}</span></li>
              ))}
              {found.cards.map(c => (
                <li key={c.id} className="flex justify-between gap-3"><span className="min-w-0">{c.name} <span className="text-muted">{c.owed > 0 ? 'card, to pay' : c.owed < 0 ? 'card, overpaid' : 'card, nothing to pay'}</span></span><span className="shrink-0 font-medium tabular-nums">{rupees(Math.abs(c.owed))}</span></li>
              ))}
            </ul>
          )}
        </section>
      )}
      {tabs.length > 2 && (
        <div role="group" aria-label="Show" className="mb-1 flex flex-wrap gap-1.5">
          {tabs.map(([key, label, n]) => <button key={key} className="chip gap-1.5" aria-pressed={now === key} onClick={() => setArea(key)}>{label}<span className="text-muted">{n}</span></button>)}
        </div>
      )}
      <ul aria-label="Results">
        {list.slice(0, most).map((h, i) => <ItemRow key={h.key} index={i} item={{ ...h, open: openHit(h) }} />)}
      </ul>
      {list.length > most && <button className="btn-soft mt-4 w-full" onClick={() => setMost(m => m + PAGE)}>Show more ({list.length - most} left)</button>}
      {total === 0 && !facts && <p className="py-8 text-muted">Nothing matches “{asked.trim()}”. Try a dish, a person, an amount, an account or a date.</p>}
    </div>
  );
}

let last = { user: '', query: '' };
/** Reached from the top of every page. Comes back to what was searched last. */
export default function SearchPage() {
  const auth = useAuth();
  const user = auth.phase === 'signed-in' ? auth.user.id : '';
  const [query, setQuery] = useState(last.user === user ? last.query : '');
  useEffect(() => { last = { user, query }; }, [user, query]);
  return (
    <PageFrame searching>
      <div className="wrap pb-10 pt-1">
        <h1 className="sr-only">Search</h1>
        <SearchBox value={query} onChange={setQuery} autoFocus={!query} />
        <div className="mt-5">
          {query.trim() ? <Results query={query} /> : <p className="text-muted">Dishes, transactions, people, accounts, notes, amounts and dates. Try “petrol last month” or “rice”.</p>}
        </div>
      </div>
    </PageFrame>
  );
}
