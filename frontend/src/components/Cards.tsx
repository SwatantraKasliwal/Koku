'use client';

import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { cardCycles, type CardCycle } from '@/lib/cards';
import { dayMonth, today } from '@/lib/dates';
import { parseAmount, rupees } from '@/lib/money';
import { ensurePage, useTransactions } from '@/lib/notes';
import { getRows, insert, remove, update, useRows } from '@/lib/store';
import { showToast, useWhenIdle } from '@/lib/ui';
import type { MoneySource } from '@/lib/types';
import { DayOfMonth, Select } from './Pickers';
import { Meter, Sheet } from './ui';

export type CardTerms = Pick<MoneySource, 'creditLimit' | 'renewalDay' | 'billingDay'>;

/** Limit, the day it renews and the day the bill comes. Nothing else about a card is ever asked. */
export function CardFields({ name, value, onChange }: { name: string; value: CardTerms; onChange: (patch: Partial<CardTerms>) => void }) {
  const [limit, setLimit] = useState(value.creditLimit ? String(value.creditLimit) : '');
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <label className="col-span-2 block">
        <span className="mb-1 block text-[13px] text-muted">Limit (₹)</span>
        <input className="field tabular-nums" inputMode="decimal" placeholder="50,000" autoComplete="off" aria-label={`${name} limit`} value={limit}
          onChange={e => { setLimit(e.target.value); const n = parseAmount(e.target.value); if (n || !e.target.value.trim()) onChange({ creditLimit: n }); }} />
      </label>
      <div className="min-w-0">
        <span className="mb-1 block text-[13px] text-muted">Limit renews on</span>
        <DayOfMonth label={`${name} renewal date`} value={value.renewalDay} onChange={renewalDay => onChange({ renewalDay })} />
      </div>
      <div className="min-w-0">
        <span className="mb-1 block text-[13px] text-muted">Billing date</span>
        <DayOfMonth label={`${name} billing date`} value={value.billingDay} onChange={billingDay => onChange({ billingDay })} />
      </div>
    </div>
  );
}

/** Asked when a card is first used without its limit or dates. */
export function CardSheet({ card, onClose }: { card: MoneySource; onClose: () => void }) {
  const [terms, setTerms] = useState<CardTerms>({ creditLimit: card.creditLimit, renewalDay: card.renewalDay, billingDay: card.billingDay });
  return (
    <Sheet title={card.name} onClose={onClose}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); update('money_sources', card.id, terms); onClose(); }}>
        <p className="text-sm text-muted">On the renewal date the amount spent starts again from zero. From the billing date on, you are reminded once a day until the bill is paid.</p>
        <CardFields name={card.name} value={terms} onChange={p => setTerms(t => ({ ...t, ...p }))} />
        <div className="flex gap-3">
          <button type="button" className="btn-soft" onClick={onClose}>Skip for now</button>
          <button className="btn-main flex-1" disabled={!terms.creditLimit && !terms.renewalDay && !terms.billingDay}>Save</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Paid: a transfer from an account to the card, so nothing is counted as spent twice. */
function payBill(c: CardCycle, accountId: string) {
  const date = today();
  const tx = insert('transactions', {
    noteId: ensurePage('money', date), date, amount: c.due, description: `${c.card.name} bill`.slice(0, 200),
    type: 'card_payment', sourceId: accountId, cardId: c.card.id,
  });
  showToast(`${c.card.name} bill marked paid`, () => remove('transactions', tx.id));
}

/** The account bills were last paid from, or the first one. */
function useAccounts() {
  const list = useRows('money_sources').filter(s => s.kind === 'account' && !s.archived);
  const txs = useRows('transactions');
  const last = [...txs].reverse().find(t => t.type === 'card_payment' && list.some(a => a.id === t.sourceId))?.sourceId;
  return { list, usual: last ?? list[0]?.id ?? '' };
}

const period = (c: CardCycle) => `${dayMonth(c.last.start)} to ${dayMonth(c.last.end)}`;

/** Each card's running cycle, and the bill of the one before it. */
export function CardPanels() {
  const sources = useRows('money_sources');
  const txs = useTransactions();
  const { usual } = useAccounts();
  const [asking, setAsking] = useState<MoneySource | null>(null);
  const cards = sources.filter(s => s.kind === 'card' && !s.archived);
  const cycles = cardCycles(sources, txs, today());
  if (!cards.length) return null;
  return (
    <section aria-label="Credit cards" data-tour="money-cards" className="space-y-2">
      {cards.map(card => {
        const c = cycles.find(x => x.card.id === card.id);
        const limit = card.creditLimit;
        return (
          <div key={card.id} className="card p-3.5">
            <button className="flex w-full items-center gap-2.5 text-left" onClick={() => setAsking(card)} aria-label={`${card.name}: limit and dates`}>
              <CreditCard size={18} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1 font-medium">{card.name}</span>
              {c ? <span className="shrink-0 font-medium tabular-nums">{rupees(c.spent)}{limit && <span className="text-sm font-normal text-muted"> / {rupees(limit)}</span>}</span>
                : <span className="shrink-0 text-sm font-medium text-good">Set limit and dates</span>}
            </button>
            {c && (
              <>
                {limit && <div className="mt-2.5"><Meter label={`${card.name} used`} value={c.spent} max={limit} /></div>}
                <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-[13px] tabular-nums text-muted">
                  <span>{limit ? (c.spent > limit ? <span className="text-bad">{rupees(c.spent - limit)} over the limit</span> : `${rupees(limit - c.spent)} left`) : `Spent since ${dayMonth(c.start)}`}</span>
                  <span>Renews {dayMonth(c.next)}</span>
                </p>
                {(c.due > 0 || c.last.spent > 0) && (
                  <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-line pt-2.5">
                    <p className="min-w-0 text-[15px] tabular-nums">
                      {c.due > 0 ? `Bill ${rupees(c.due)}` : `Last bill ${rupees(c.last.spent)}`}
                      <span className="block text-[13px] text-muted">{c.due > c.last.spent && c.last.spent > 0 ? `${rupees(c.last.spent)} from ${period(c)}, the rest older` : period(c)}{c.due > 0 && !c.remind ? ` · bill on ${dayMonth(c.billDate)}` : ''}</span>
                    </p>
                    {c.due > 0
                      ? <button className="btn-main shrink-0" aria-label={`Mark ${card.name} bill paid`} onClick={() => payBill(c, usual)}>Paid</button>
                      : <span className="pill-good">Paid</span>}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
      {asking && <CardSheet card={asking} onClose={() => setAsking(null)} />}
    </section>
  );
}

/** Once a day, until the bill is paid. */
export function BillReminder({ userId }: { userId: string }) {
  const sources = useRows('money_sources');
  const txs = useTransactions();
  const { list, usual } = useAccounts();
  const now = today();
  const key = `notepad_bill_asked_${userId}`;
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const due = cardCycles(sources, txs, now).filter(c => c.remind);

  const whenIdle = useWhenIdle();
  const waiting = due.length > 0;
  useEffect(() => {
    if (!waiting || localStorage.getItem(key) === now) return;
    return whenIdle(() => { localStorage.setItem(key, now); setOpen(true); });
  }, [waiting, now, key, whenIdle]);

  // The last one paid: nothing left to ask.
  useEffect(() => { if (open && !waiting) setOpen(false); }, [open, waiting]);
  if (!open || !waiting) return null;
  return (
    <Sheet title={due.length === 1 ? 'Card bill to pay' : 'Card bills to pay'} onClose={() => setOpen(false)}>
      <ul>
        {due.map(c => (
          <li key={c.card.id} className="flex items-center justify-between gap-3 border-b border-line py-3">
            <p className="min-w-0">
              <span className="block text-2xl font-medium tabular-nums">{rupees(c.due)}</span>
              <span className="block text-sm text-muted">{c.card.name}, {period(c)}</span>
            </p>
            <button className="btn-main shrink-0" aria-label={`Mark ${c.card.name} bill paid`} onClick={() => payBill(c, from ?? usual)}>Paid</button>
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm text-muted">Paid from</span>
          <Select className="!w-40" label="Paid from" value={from ?? usual} onChange={setFrom} options={list.map(a => ({ value: a.id, label: a.name }))} />
        </div>
      )}
      <button className="btn-soft mt-4 w-full" onClick={() => setOpen(false)}>Remind me tomorrow</button>
    </Sheet>
  );
}

/** What choosing a card means for its limit, under the amount being typed. */
export function CardHint({ card, onSet }: { card: MoneySource; onSet: () => void }) {
  const txs = useTransactions();
  const c = cardCycles([card], txs, today())[0];
  if (!c || !card.creditLimit) {
    return <p className="text-sm text-muted"><button type="button" className="min-h-[32px] font-medium text-good" onClick={onSet}>Set {card.name}’s {c ? 'limit' : 'limit and dates'}</button></p>;
  }
  const left = card.creditLimit - c.spent;
  return <p className="text-sm tabular-nums text-muted">{left >= 0 ? `${rupees(left)} left` : `${rupees(-left)} over the limit`} on {card.name} until {dayMonth(c.next)}</p>;
}

export const needsTerms = (id: string) => {
  const s = getRows('money_sources').find(x => x.id === id);
  return s?.kind === 'card' && (!s.billingDay || !s.renewalDay || !s.creditLimit) ? s : null;
};
