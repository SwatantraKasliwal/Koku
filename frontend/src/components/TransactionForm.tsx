'use client';

import { useRef, useState } from 'react';
import { NotebookPen, Plus } from 'lucide-react';
import { firstOpenDay, today } from '@/lib/dates';
import { isLoan, isOut } from '@/lib/loans';
import { looksLikeCardBill, parseAmount, rupees, type CardBalance } from '@/lib/money';
import { ensurePage, titleOf } from '@/lib/notes';
import { go } from '@/lib/route';
import { getRows, insert, remove, restore, update, useRows } from '@/lib/store';
import { showToast } from '@/lib/ui';
import type { LoanKind, MoneySource, Transaction, TransactionType } from '@/lib/types';
import { CardHint, CardSheet, needsTerms } from './Cards';
import { loanPlaces } from './Loans';
import { DatePicker, Select } from './Pickers';
import { Choices, Field, Sheet } from './ui';
import { SourcesEditor } from './Sources';

interface Draft { amount: string; description: string; type: TransactionType; sourceId: string; cardId: string; intoId: string; person: string; date: string }

const ADD = '+';

/** What each type can be paid from or into. An archived source stays only where already chosen. */
function options(type: TransactionType, sources: MoneySource[], keep?: string) {
  const ok = (s: MoneySource) => !s.archived || s.id === keep;
  if (type === 'income') return sources.filter(s => s.kind === 'income' && ok(s));
  if (isLoan(type)) return loanPlaces(type, sources, keep);
  if (type === 'card_payment') return sources.filter(s => s.kind === 'account' && ok(s));
  // Accounts before cards: what is chosen until something else is.
  return sources.filter(s => s.kind !== 'income' && ok(s)).sort((a, b) => Number(a.kind === 'card') - Number(b.kind === 'card'));
}

/** Where income can be put: accounts, then cards (a refund or cashback). */
const places = (sources: MoneySource[], keep?: string | null) => sources
  .filter(s => s.kind !== 'income' && (!s.archived || s.id === keep))
  .sort((a, b) => Number(a.kind === 'card') - Number(b.kind === 'card'));

/** Where this source's income went last time. Nothing until it has been answered once. */
const usualPlace = (sourceId: string) => getRows('transactions')
  .filter(t => t.type === 'income' && t.sourceId === sourceId && t.intoId)
  .reduce<Transaction | null>((a, t) => (!a || t.createdAt > a.createdAt ? t : a), null)?.intoId;

function useDraft(start: Draft, sources: MoneySource[], saved?: Transaction) {
  const [draft, setDraft] = useState(start);
  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const cards = sources.filter(s => s.kind === 'card' && (!s.archived || s.id === saved?.cardId));
  const list = options(draft.type, sources, saved?.sourceId);
  // A source picked for another type doesn't carry over; fall back to the first valid one.
  const sourceId = list.some(s => s.id === draft.sourceId) ? draft.sourceId : list[0]?.id ?? '';
  const cardId = cards.some(c => c.id === draft.cardId) ? draft.cardId : cards[0]?.id ?? '';
  const amount = parseAmount(draft.amount);
  const isBill = draft.type === 'card_payment';
  const isIncome = draft.type === 'income';
  const loan = isLoan(draft.type) ? draft.type : null;
  const into = places(sources, saved?.intoId);
  const intoId = !isIncome ? ''
    : into.find(s => s.id === draft.intoId)?.id
      ?? (into.length === 1 ? into[0].id : saved?.type === 'income' ? '' : into.find(s => s.id === usualPlace(sourceId))?.id ?? '');
  const row = amount && sourceId && (!isBill || cardId)
    ? { amount, sourceId, cardId: isBill ? cardId : null, intoId: intoId || null, person: loan ? draft.person.trim() || null : null, type: draft.type, description: draft.description.trim(), date: draft.date }
    : null;
  const [asking, setAsking] = useState<MoneySource | null>(null);
  return { asking, setAsking, draft, set, cards, list, sourceId, cardId, isBill, isIncome, loan, into, intoId, row };
}

type DraftState = ReturnType<typeof useDraft>;

function TypeChoice({ d }: { d: DraftState }) {
  return (
    <Choices label="Type" value={d.loan ? 'loan' : d.draft.type} onChange={type => d.set({ type: type === 'loan' ? 'lent' : type as TransactionType })} options={[
      { value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' },
      ...(d.cards.length || d.isBill ? [{ value: 'card_payment' as const, label: 'Card bill' }] : []),
      { value: 'loan', label: 'Loan' },
    ]} />
  );
}

const LOANS: { value: LoanKind; label: string }[] = [
  { value: 'lent', label: 'Lent to' }, { value: 'borrowed', label: 'Borrowed from' }, { value: 'got_back', label: 'Got back from' }, { value: 'paid_back', label: 'Paid back to' },
];

/** Which way the money went, and who it concerns. */
function LoanFields({ d }: { d: DraftState }) {
  if (!d.loan) return null;
  return (
    <div className="flex gap-2">
      <Select className="!w-auto flex-1 !gap-1 !px-2.5" label="Loan" value={d.loan} options={LOANS} onChange={type => d.set({ type })} />
      <input className="field flex-1" placeholder="Name" aria-label="Person" maxLength={60} autoComplete="off" value={d.draft.person} onChange={e => d.set({ person: e.target.value })} />
    </div>
  );
}

function SourceSelects({ d, onManage }: { d: DraftState; onManage: () => void }) {
  // The first time a card is used, its limit and billing date are asked for.
  const two = d.isIncome || d.isBill;
  const choose = (sourceId: string) => { d.set({ sourceId, intoId: '' }); d.setAsking(needsTerms(sourceId)); };
  // Two of them share a line of their own on a phone.
  return (
    <div className={two ? 'flex w-full gap-2 sm:contents' : 'contents'}>
      <Select
        className={`!w-auto flex-[1_1_7rem] ${two ? '!gap-1 !px-2.5 sm:!gap-2 sm:!px-3' : ''}`} value={d.sourceId} label={d.isIncome ? 'Income source' : d.loan && !isOut(d.loan) ? 'Stored in' : 'Paid from'}
        options={[...d.list.map(s => ({ value: s.id, label: d.loan ? `${isOut(d.loan) ? 'from' : 'into'} ${s.name}` : s.name })), { value: ADD, label: 'Edit list…', action: true }]}
        onChange={id => (id === ADD ? onManage() : choose(id))}
      />
      {d.isIncome && (
        <Select className={`!w-auto flex-[1_1_7rem] ${two ? '!gap-1 !px-2.5 sm:!gap-2 sm:!px-3' : ''}`} value={d.intoId} label="Stored in" placeholder="Stored in?" onChange={intoId => d.set({ intoId })}
          options={d.into.map(s => ({ value: s.id, label: s.kind === 'card' ? `back to ${s.name}` : `into ${s.name}` }))} />
      )}
      {d.isBill && (
        <Select className={`!w-auto flex-[1_1_7rem] ${two ? '!gap-1 !px-2.5 sm:!gap-2 sm:!px-3' : ''}`} value={d.cardId} label="Card being paid" onChange={cardId => d.set({ cardId })}
          options={d.cards.map(c => ({ value: c.id, label: `to ${c.name}` }))} />
      )}
    </div>
  );
}

/** Catches the usual way a card purchase gets counted twice. */
function BillHint({ d }: { d: DraftState }) {
  if (d.draft.type !== 'expense' || !d.cards.length || !looksLikeCardBill(d.draft.description, d.cards)) return null;
  return (
    <p className="text-sm text-muted">
      Paying a card bill? Those purchases are already counted.{' '}
      <button type="button" className="min-h-[32px] font-medium text-good" onClick={() => d.set({ type: 'card_payment' })}>Record as card bill</button>
    </p>
  );
}

/** What paying income back to a card does, where it is chosen. */
function RefundHint({ d }: { d: DraftState }) {
  const card = d.isIncome && d.into.find(s => s.id === d.intoId && s.kind === 'card');
  return card ? <p className="text-sm text-muted">Comes off what you owe on {card.name}.</p> : null;
}

const ManageSources = ({ onClose }: { onClose: () => void }) => (
  <Sheet title="Money sources" onClose={onClose}>
    <div className="pb-2 pt-1"><SourcesEditor /></div>
    <button className="btn-main mt-4 w-full" onClick={onClose}>Done</button>
  </Sheet>
);

/** The line being written, pinned under the list. Type, source and day stay for the next one. */
export function TransactionComposer({ date, sources, cards, min, max }: { date: string; sources: MoneySource[]; cards: CardBalance[]; min: string; max: string }) {
  const d = useDraft({
    amount: '', description: '', type: 'expense', sourceId: '', cardId: '', intoId: '', person: '',
    date: date > max ? max : date < min ? min : date,
  }, sources);
  const [managing, setManaging] = useState(false);
  const [bad, setBad] = useState(false);
  const amount = useRef<HTMLInputElement>(null);
  const card = d.draft.type === 'expense' ? d.cards.find(c => c.id === d.sourceId) : undefined;
  const unplaced = d.isIncome && !d.intoId;
  const owed = d.isBill ? cards.find(c => c.id === d.cardId)?.owed ?? 0 : 0;

  return (
    <div className="pinned glass-up sticky bottom-0 z-10 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2" data-tour="money-add">
      <form
        className="wrap"
        aria-label="Add transaction"
        onSubmit={e => {
          e.preventDefault();
          if (!d.row) { setBad(true); amount.current?.focus(); return; }
          if (unplaced) { setBad(true); return; }
          insert('transactions', { noteId: ensurePage('money', d.row.date), ...d.row });
          d.set({ amount: '', description: '', person: '' });
          setBad(false);
          amount.current?.focus();
        }}
      >
        <div className="card space-y-2 p-2.5">
          <div className="flex gap-2">
            <div className="relative w-[7.25rem] shrink-0 sm:w-[9rem]">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden>₹</span>
              <input ref={amount} className="field pl-7 tabular-nums" inputMode="decimal" placeholder="Amount" aria-label="Amount" aria-invalid={bad && !d.row} autoComplete="off"
                value={d.draft.amount} onChange={e => { d.set({ amount: e.target.value }); setBad(false); }} />
            </div>
            <input className="field flex-1" placeholder={d.isBill ? 'Card bill' : 'What for?'}
              aria-label="Description" maxLength={200} autoComplete="off" enterKeyHint="done"
              value={d.draft.description} onChange={e => d.set({ description: e.target.value })} />
          </div>
          <TypeChoice d={d} />
          <LoanFields d={d} />
          <div className="flex flex-wrap gap-2">
            <SourceSelects d={d} onManage={() => setManaging(true)} />
            <DatePicker chip value={d.draft.date} min={min} max={max} onChange={date => d.set({ date })} />
            {d.isIncome || d.isBill
              ? <button className="btn-main flex-1 px-3.5 sm:flex-none" aria-label="Add">Add</button>
              : <button className="btn-main shrink-0 px-3.5" aria-label="Add"><Plus size={20} aria-hidden className="sm:hidden" /><span className="hidden sm:inline">Add</span></button>}
          </div>
          <BillHint d={d} />
          <RefundHint d={d} />
          {card && <CardHint card={card} onSet={() => d.setAsking(card)} />}
          {owed > 0 && (
            <p className="text-sm text-muted">
              {rupees(owed)} due.{' '}
              <button type="button" className="min-h-[32px] font-medium text-good" onClick={() => d.set({ amount: String(owed) })}>Pay in full</button>
            </p>
          )}
          {bad && (!d.row || unplaced) && <p role="alert" className="text-sm text-bad">
            {d.row ? 'Choose where this money is stored: an account, or the card it was paid back to.' : parseAmount(d.draft.amount) ? 'Add a source first: choose “Edit list…”.' : 'Enter an amount, such as 500 or 1,250.50.'}
          </p>}
        </div>
      </form>
      {managing && <ManageSources onClose={() => setManaging(false)} />}
      {d.asking && <CardSheet card={d.asking} onClose={() => d.setAsking(null)} />}
    </div>
  );
}

export function TransactionEditor({ tx, sources, onClose }: { tx: Transaction; sources: MoneySource[]; onClose: () => void }) {
  const d = useDraft({
    amount: String(tx.amount), description: tx.description, type: tx.type, sourceId: tx.sourceId, cardId: tx.cardId ?? '', intoId: tx.intoId ?? '', person: tx.person ?? '', date: tx.date,
  }, sources, tx);
  const from = useRows('notes').find(n => n.id === tx.fromNoteId);
  const [managing, setManaging] = useState(false);
  const [bad, setBad] = useState(false);

  return (
    <Sheet title="Edit transaction" onClose={onClose}>
      <form className="space-y-4" onSubmit={e => {
        e.preventDefault();
        if (!d.row) { setBad(true); return; }
        // A new date may belong to another month's note.
        update('transactions', tx.id, d.row.date === tx.date ? d.row : { ...d.row, noteId: ensurePage('money', d.row.date) });
        onClose();
      }}>
        <TypeChoice d={d} />
        <LoanFields d={d} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <input className="field tabular-nums" inputMode="decimal" value={d.draft.amount} onChange={e => { d.set({ amount: e.target.value }); setBad(false); }} />
          </Field>
          <Field label="Date" group>
            <DatePicker min={tx.date < firstOpenDay() ? tx.date : firstOpenDay()} max={today()} value={d.draft.date} onChange={date => d.set({ date })} />
          </Field>
        </div>
        <Field label="Description">
          <input className="field" maxLength={200} value={d.draft.description} onChange={e => d.set({ description: e.target.value })} />
        </Field>
        <div>
          <span className="mb-1 block text-sm text-muted">{d.draft.type === 'income' ? 'Source, and where it is stored' : d.loan && !isOut(d.loan) ? 'Stored in' : 'Paid from'}</span>
          <div className="flex flex-wrap gap-3"><SourceSelects d={d} onManage={() => setManaging(true)} /></div>
        </div>
        <BillHint d={d} />
        <RefundHint d={d} />
        {from && (
          <button type="button" className="flex min-h-[44px] w-full items-center gap-2 text-left text-[15px] text-good" onClick={() => go({ note: from.id })}>
            <NotebookPen size={17} strokeWidth={1.75} className="shrink-0" aria-hidden /><span className="min-w-0 truncate">From the note “{titleOf(from)}”</span>
          </button>
        )}
        {bad && <p role="alert" className="text-sm text-bad">Enter an amount and choose a source.</p>}
        <div className="flex gap-3">
          <button type="button" className="btn-soft text-bad" onClick={() => {
            remove('transactions', tx.id);
            showToast('Transaction deleted', () => restore('transactions', tx.id));
            onClose();
          }}>Delete</button>
          <button className="btn-main flex-1">Save</button>
        </div>
      </form>
      {managing && <ManageSources onClose={() => setManaging(false)} />}
      {d.asking && <CardSheet card={d.asking} onClose={() => d.setAsking(null)} />}
    </Sheet>
  );
}
