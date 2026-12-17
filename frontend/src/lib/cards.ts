import { addDays, addMonths, monthEnd, monthStart } from './dates.ts';
import type { MoneySource, Transaction } from './types.ts';

/** That day in `iso`'s month. The 31st is the last day of a shorter month. */
function dayIn(iso: string, day: number): string {
  const last = monthEnd(iso);
  const date = `${monthStart(iso).slice(0, 8)}${String(day).padStart(2, '0')}`;
  return date < last ? date : last;
}

/** The cycle `date` falls in: from its first day up to the day before the next one. */
export function cycleOf(day: number, date: string): { start: string; end: string; next: string } {
  const here = dayIn(date, day);
  const start = here <= date ? here : dayIn(addMonths(date, -1), day);
  const next = dayIn(addMonths(start, 1), day);
  return { start, end: addDays(next, -1), next };
}

export interface CardCycle {
  card: MoneySource;
  start: string;
  next: string;
  /** Spent since the limit renewed: back to zero the next time. */
  spent: number;
  last: { start: string; end: string; spent: number };
  /** Billed and not paid yet, from the last cycle or any before it. */
  due: number;
  /** When the last cycle's bill comes. */
  billDate: string;
  /** The bill has come, or an older one was never paid: time to ask about it. */
  remind: boolean;
}

/**
 * Where a card stands today, or null until a date is known. The limit
 * renews on one day and the bill comes on another; with only one of them given, it is both. `due` follows the
 * payments on record, so a bill recorded by hand settles it just as "Paid" does, and
 * deleting that payment brings it back. Money paid back to the card comes off the cycle it
 * arrives in, and what is more than that cycle's spending comes off the bill.
 */
export function cardCycle(card: MoneySource, txs: Transaction[], today: string): CardCycle | null {
  const renews = card.renewalDay ?? card.billingDay;
  if (!renews) return null;
  const now = cycleOf(renews, today);
  const last = cycleOf(renews, addDays(now.start, -1));
  const bill = cycleOf(card.billingDay ?? renews, now.start);
  const billDate = bill.start === now.start ? bill.start : bill.next;
  const paise = (n: number) => Math.round(n * 100);
  let spent = 0, lastSpent = 0, billed = 0, paid = 0;
  for (const t of txs) {
    if (t.type === 'card_payment' && t.cardId === card.id) paid += paise(t.amount);
    const back = t.type === 'income' && t.intoId === card.id;
    if (!back && (t.type !== 'expense' || t.sourceId !== card.id)) continue;
    const v = back ? -paise(t.amount) : paise(t.amount);
    if (t.date >= now.start) { spent += v; continue; }
    billed += v;
    if (t.date >= last.start) lastSpent += v;
  }
  if (spent < 0) { paid -= spent; spent = 0; }
  lastSpent = Math.max(0, lastSpent);
  const due = Math.max(0, billed - paid);
  return {
    card, start: now.start, next: now.next, spent: spent / 100,
    last: { start: last.start, end: last.end, spent: lastSpent / 100 },
    due: due / 100, billDate,
    remind: due > 0 && (today >= billDate || due > lastSpent),
  };
}

export const cardCycles = (sources: MoneySource[], txs: Transaction[], today: string): CardCycle[] =>
  sources.filter(s => s.kind === 'card' && !s.archived).map(c => cardCycle(c, txs, today)).filter(c => c !== null);
