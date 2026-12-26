'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, HandCoins, X } from 'lucide-react';
import { dayMonth, shortDate, today } from '@/lib/dates';
import { balances, isOut, lineDates, LOAN_LABEL, loanKey, loanSource, loanText, notePeople, openLoans, readLoans, type Balance, type LoanLine } from '@/lib/loans';
import { parseAmount, rupees } from '@/lib/money';
import { ensurePage, openOn, useTransactions } from '@/lib/notes';
import { go } from '@/lib/route';
import { getRows, insert, remove, update, useRows } from '@/lib/store';
import { showToast } from '@/lib/ui';
import type { LoanKind, MoneySource, Note, Transaction } from '@/lib/types';
import { Select } from './Pickers';
import { Field, Sheet } from './ui';

/** What a loan can come from or go into: accounts, then cards. Nobody borrows into a card. */
export const loanPlaces = (kind: LoanKind, sources: MoneySource[], keep?: string) => sources
  .filter(s => (s.kind === 'account' || (s.kind === 'card' && kind !== 'borrowed')) && (!s.archived || s.id === keep))
  .sort((a, b) => Number(a.kind === 'card') - Number(b.kind === 'card'));

/** The account loans went through last time. Nothing until it has been chosen once. */
const usual = () => [...getRows('transactions')].reverse().find(t => t.type === 'lent' || t.type === 'borrowed' || t.type === 'got_back' || t.type === 'paid_back')?.sourceId;

function PlaceSelect({ kind, value, sources, onChange, className }: { kind: LoanKind; value: string; sources: MoneySource[]; onChange: (id: string) => void; className?: string }) {
  return (
    <Select className={className} label={isOut(kind) ? 'Paid from' : 'Stored in'} placeholder="Which account?" value={value} onChange={onChange}
      options={loanPlaces(kind, sources, value).map(s => ({ value: s.id, label: `${isOut(kind) ? 'from' : 'into'} ${s.name}` }))} />
  );
}

// ─── In a written note ──────────────────────────────────────────────────────

const skippedKey = (noteId: string) => `notepad_loans_skipped_${noteId}`;
/** Only a number is kept on the device, not what the note said. */
const hash = (s: string) => { let h = 5381; for (const c of s) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) | 0; return h; };
const skippedIn = (noteId: string): number[] => { try { return JSON.parse(localStorage.getItem(skippedKey(noteId)) ?? '[]'); } catch { return []; } };

/** The note's loans, read again once typing pauses. */
function useNoteLoans(note?: Note) {
  const text = note ? loanSource(note) : '';
  const [read, setRead] = useState(text);
  useEffect(() => {
    if (read === text) return;
    const t = setTimeout(() => setRead(text), 450);
    return () => clearTimeout(t);
  }, [read, text]);
  const loans = useMemo(() => readLoans(read), [read]);
  const all = useRows('transactions');
  const linked = useMemo(() => all.filter(t => note && t.fromNoteId === note.id), [all, note]);
  return { loans, linked };
}

/** Everyone this note lent to or borrowed from, with where things stand in Money. Leads to their last entry there. */
export function NoteLinks({ note }: { note: Note }) {
  const all = useTransactions();
  const people = useMemo(() => notePeople(all.filter(t => t.fromNoteId === note.id), all), [all, note.id]);
  if (!people.length) return null;
  return (
    <ul aria-label="In Money" className="border-b border-rule py-1 pl-[calc(var(--gutter)+0.75rem)] pr-3 sm:pl-[calc(var(--gutter)+1rem)]">
      {people.map(p => (
        <li key={p.person}>
          <button className="flex min-h-[44px] w-full items-center gap-2 py-1 text-left" onClick={() => openOn('money', p.last)}>
            <Check size={15} strokeWidth={2.5} className="shrink-0 text-good" aria-hidden />
            <span className="min-w-0 flex-1 text-[15px] leading-snug">
              {p.person}
              <span className="block text-[13px] text-muted">{p.amount ? owes(p) : 'settled'} · {p.count} {p.count === 1 ? 'entry' : 'entries'} here</span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className={`block font-medium leading-snug ${p.amount > 0 ? 'text-good' : p.amount < 0 ? 'text-bad' : 'text-muted'}`}>{rupees(Math.abs(p.amount))}</span>
              <span className="block text-[13px] leading-snug text-muted">{shortDate(p.last)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The day each loan was put in Money, by line of the note. Empty for a note without any. */
export function useLineDates(note?: Note): Map<number, string> {
  const all = useRows('transactions');
  return useMemo(() => {
    const linked = note ? all.filter(t => t.fromNoteId === note.id) : [];
    return note && linked.length ? lineDates(note, linked) : new Map();
  }, [all, note]);
}

/**
 * Those days, faint at the right of their lines. A text box can't hold them, so the text is laid
 * out once more over it, unseen: `className` has to be the box's own, or the lines drift apart.
 */
export function LineDates({ text, dates, className }: { text: string; dates: Map<number, string>; className: string }) {
  if (!dates.size) return null;
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre-wrap text-transparent [overflow-wrap:break-word] ${className}`} style={{ backgroundImage: 'none' }}>
      {text.split('\n').map((line, i) => (
        <div key={i}>
          {line || '\u200b'}
          {dates.has(i) && <span data-line-date className="absolute right-3 text-[13px] tabular-nums text-muted opacity-70">{dayMonth(dates.get(i)!)}</span>}
        </div>
      ))}
    </div>
  );
}

/** Scrolls the line being typed out from under the offer that just appeared. */
function showTypedLine(offer: HTMLElement) {
  const box = document.activeElement;
  if (!(box instanceof HTMLTextAreaElement)) return;
  // A text box doesn't say where its caret is: lay the text before it out the same way and measure.
  const copy = document.createElement('div');
  copy.className = box.className;
  copy.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;min-height:0;padding-bottom:0;width:${box.clientWidth}px`;
  copy.textContent = `${box.value.slice(0, box.selectionEnd)}\u200b`;
  box.parentElement!.append(copy);
  const hidden = box.getBoundingClientRect().top + copy.offsetHeight + 8 - offer.getBoundingClientRect().top;
  copy.remove();
  if (hidden > 0) window.scrollBy({ top: hidden });
}

/** Offers to put a loan written in the note into Money. Asks which account; nothing is recorded unasked. */
export function NoteLoans({ note }: { note: Note }) {
  const { loans, linked } = useNoteLoans(note);
  const [skipped, setSkipped] = useState(() => skippedIn(note.id));
  const open = openLoans(loans, linked).filter(o => !skipped.includes(hash(loanKey(o.loan))));
  // The last one is the one being written.
  const now = open.at(-1);
  const section = useRef<HTMLElement>(null);
  const offered = !!now;
  useEffect(() => { if (offered) showTypedLine(section.current!); }, [offered]);
  if (!now) return null;
  const skip = () => {
    const next = [...skipped, hash(loanKey(now.loan))];
    setSkipped(next);
    localStorage.setItem(skippedKey(note.id), JSON.stringify(next));
  };
  return (
    <section ref={section} aria-label="Lent or borrowed" className="offer pinned glass-up sticky bottom-0 z-10 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
      <div className="wrap"><LoanCard key={`${loanKey(now.loan)}${open.length}`} noteId={note.id} loan={now.loan} was={now.was} more={open.length - 1} onSkip={skip} /></div>
    </section>
  );
}

function LoanCard({ noteId, loan, was, more, onSkip }: { noteId: string; loan: LoanLine; was?: Transaction; more: number; onSkip: () => void }) {
  const sources = useRows('money_sources');
  const places = loanPlaces(loan.kind, sources, was?.sourceId);
  const [place, setPlace] = useState<string | undefined>(was?.sourceId ?? usual());
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState(false);
  const sourceId = places.find(s => s.id === place)?.id ?? (places.length === 1 ? places[0].id : '');
  const amount = loan.amount ?? parseAmount(typed);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !sourceId) { setAsked(true); return; }
    const row = { amount, type: loan.kind, sourceId, person: loan.person || null };
    if (was) { update('transactions', was.id, row); showToast('Updated in Money'); return; }
    const date = today();
    const tx = insert('transactions', { ...row, noteId: ensurePage('money', date), date, description: '', cardId: null, intoId: null, fromNoteId: noteId });
    showToast('Added to Money', () => remove('transactions', tx.id));
  };

  return (
    <form onSubmit={save} className="card p-3">
      <div className="flex items-start gap-2.5">
        <HandCoins size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-good" aria-hidden />
        <p className="min-w-0 flex-1 leading-snug">
          <span className="font-medium">{loanText(loan.kind, loan.person)}{loan.amount !== null && <span className="tabular-nums"> · {rupees(loan.amount)}</span>}</span>
          <span className="block text-[13px] text-muted">
            {was ? `Changed in the note. Money has ${LOAN_LABEL[was.type as LoanKind].toLowerCase()} ${rupees(was.amount)}.` : more > 0 ? `${more} more in this note` : 'Add it to Money?'}
          </span>
        </p>
        <button type="button" className="icon-btn -mr-2 -mt-2" aria-label="Not now" onClick={onSkip}><X size={18} /></button>
      </div>
      {places.length === 0 ? (
        <button type="button" className="btn-soft mt-2 w-full" onClick={() => go({ open: 'money' })}>Set up Money first</button>
      ) : (
        <>
          {loan.amount === null && (
            <input className="field mt-2 tabular-nums" inputMode="decimal" autoComplete="off" placeholder={`${loan.foreign} in rupees`} aria-label="Amount in rupees" value={typed}
              onChange={e => { setTyped(e.target.value); setAsked(false); }} />
          )}
          <div className="mt-2 flex gap-2">
            <PlaceSelect className="!w-auto flex-1" kind={loan.kind} value={sourceId} sources={sources} onChange={id => { setPlace(id); setAsked(false); }} />
            <button className="btn-main shrink-0">{was ? 'Update' : 'Add'}</button>
          </div>
          {asked && <p role="alert" className="mt-1.5 text-sm text-bad">{amount ? 'Choose the account first.' : 'Enter the amount in rupees.'}</p>}
        </>
      )}
    </form>
  );
}

// ─── On the money page ──────────────────────────────────────────────────────

export const owes = (b: Pick<Balance, 'amount'>) => (b.amount > 0 ? 'owes you' : 'you owe');

/** Who still owes whom. Gone once everything is settled. */
export function LoanPanel({ txs }: { txs: Transaction[] }) {
  const list = useMemo(() => balances(txs), [txs]);
  const [settling, setSettling] = useState<Balance | null>(null);
  if (!list.length) return null;
  return (
    <section aria-label="Lent and borrowed" data-tour="money-loans" className="card px-3.5 py-3">
      <h2 className="flex items-center gap-2 font-medium"><HandCoins size={18} strokeWidth={1.75} className="text-muted" aria-hidden />Lent and borrowed</h2>
      <ul className="mt-1">
        {list.map(b => (
          <li key={b.person} className="flex items-center gap-3 border-b border-line py-2 last:border-b-0 last:pb-0">
            <p className="min-w-0 flex-1 text-[15px] leading-snug">{b.person}<span className="block text-[13px] text-muted">{owes(b)} · {shortDate(b.last)}</span></p>
            <span className={`shrink-0 font-medium tabular-nums ${b.amount > 0 ? 'text-good' : 'text-bad'}`}>{rupees(Math.abs(b.amount))}</span>
            <button className="btn-soft !min-h-[40px] shrink-0 !px-3" aria-label={`Settle with ${b.person}`} onClick={() => setSettling(b)}>Settle</button>
          </li>
        ))}
      </ul>
      {settling && <SettleSheet balance={settling} onClose={() => setSettling(null)} />}
    </section>
  );
}

function SettleSheet({ balance, onClose }: { balance: Balance; onClose: () => void }) {
  const kind: LoanKind = balance.amount > 0 ? 'got_back' : 'paid_back';
  const sources = useRows('money_sources');
  const places = loanPlaces(kind, sources);
  const [amount, setAmount] = useState(String(Math.abs(balance.amount)));
  const [place, setPlace] = useState(usual());
  const sourceId = places.find(s => s.id === place)?.id ?? places[0]?.id ?? '';
  const value = parseAmount(amount);
  return (
    <Sheet title={loanText(kind, balance.person)} onClose={onClose}>
      <form className="space-y-4" onSubmit={e => {
        e.preventDefault();
        if (!value || !sourceId) return;
        const date = today();
        const tx = insert('transactions', {
          noteId: ensurePage('money', date), date, amount: value, description: '', type: kind, sourceId, cardId: null, intoId: null,
          person: balance.person === 'Someone' ? null : balance.person, fromNoteId: null,
        });
        showToast(`${loanText(kind, balance.person)}: ${rupees(value)}`, () => remove('transactions', tx.id));
        onClose();
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)"><input className="field tabular-nums" inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <Field label="Account" group><PlaceSelect kind={kind} value={sourceId} sources={sources} onChange={setPlace} /></Field>
        </div>
        <button className="btn-main w-full" disabled={!value}>Record</button>
      </form>
    </Sheet>
  );
}
