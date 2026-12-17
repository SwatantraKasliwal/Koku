import { isLoan, isOut } from './loans.ts';
import type { MoneySource, Transaction } from './types.ts';

// Amounts are added in paise: 0.1 + 0.2 must be 0.30.
const paise = (n: number) => Math.round(n * 100);

export interface Line { name: string; amount: number }

export interface MoneySummary {
  income: number;
  expense: number;
  net: number;
  incomeBySource: Line[];
  /** Empty until any income says where it was put. */
  incomeByPlace: Line[];
  expenseByItem: Line[];
  expenseBySource: Line[];
  cardSpend: number;
  cardPaid: number;
}

const toLines = (m: Map<string, number>, name: (key: string) => string): Line[] =>
  [...m].map(([k, v]) => ({ name: name(k), amount: v / 100 })).sort((a, b) => b.amount - a.amount);

/**
 * A card purchase is an expense the day it is made. Paying the card's bill later
 * ('card_payment') only moves money from an account to the card, so it counts as
 * neither income nor expense: otherwise the same purchase would be spent twice.
 * Loans count as neither, too: what was lent is still owed, what was borrowed has to go back.
 * Income paid back to a card (a refund, cashback) is income, and lowers what the card is owed.
 */
export function summarize(txs: Transaction[], sources: MoneySource[]): MoneySummary {
  const byId = new Map(sources.map(s => [s.id, s]));
  const sourceName = (id: string) => byId.get(id)?.name ?? 'Removed source';
  const incomeBy = new Map<string, number>();
  const placeBy = new Map<string, number>();
  const expenseBy = new Map<string, number>();
  const items = new Map<string, number>();
  const itemName = new Map<string, string>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  let income = 0, expense = 0, cardSpend = 0, cardPaid = 0;

  for (const t of txs) {
    const v = paise(t.amount);
    if (isLoan(t.type)) continue;
    if (t.type === 'card_payment') { cardPaid += v; continue; }
    if (t.type === 'income') { income += v; add(incomeBy, t.sourceId, v); add(placeBy, t.intoId ?? '', v); continue; }
    expense += v;
    add(expenseBy, t.sourceId, v);
    if (byId.get(t.sourceId)?.kind === 'card') cardSpend += v;
    const label = t.description.trim() || 'Unlabelled';
    const key = label.toLowerCase();
    if (!itemName.has(key)) itemName.set(key, label);
    add(items, key, v);
  }

  return {
    income: income / 100,
    expense: expense / 100,
    net: (income - expense) / 100,
    incomeBySource: toLines(incomeBy, sourceName),
    incomeByPlace: [...placeBy.keys()].some(Boolean) ? toLines(placeBy, id => (id ? sourceName(id) : 'Not noted')) : [],
    expenseByItem: toLines(items, k => itemName.get(k)!),
    expenseBySource: toLines(expenseBy, sourceName),
    cardSpend: cardSpend / 100,
    cardPaid: cardPaid / 100,
  };
}

/** What a transaction puts on a card, in paise: below zero when money went back to it. Bills are apart. */
export function onCard(t: Transaction, cardId: string): number {
  if (t.type === 'income') return t.intoId === cardId ? -paise(t.amount) : 0;
  if (t.type === 'card_payment' || t.sourceId !== cardId) return 0;
  return (isLoan(t.type) && !isOut(t.type) ? -1 : 1) * paise(t.amount);
}

export interface CardBalance { id: string; name: string; spent: number; paid: number; owed: number }

/** What each card is owed: everything spent on it, less every bill paid and everything paid back to it. Needs ALL transactions. */
export function cardBalances(txs: Transaction[], sources: MoneySource[]): CardBalance[] {
  return sources.filter(s => s.kind === 'card').map(card => {
    let spent = 0, paid = 0;
    for (const t of txs) {
      const v = onCard(t, card.id);
      if (v > 0) spent += v; else paid -= v;
      if (t.type === 'card_payment' && t.cardId === card.id) paid += paise(t.amount);
    }
    return { id: card.id, name: card.name, spent: spent / 100, paid: paid / 100, owed: (spent - paid) / 100 };
  });
}

/** An "expense" that reads like a card bill is probably a payment, not new spending. */
export function looksLikeCardBill(description: string, cards: MoneySource[]): boolean {
  const d = description.toLowerCase();
  if (!/\b(bill|payment|paid|pay|due|dues)\b/.test(d)) return false;
  return /\b(credit\s*card|card|cc)\b/.test(d) || cards.some(c => d.includes(c.name.toLowerCase()));
}

/** Names only: anything long enough to be a card or account number is refused. */
export const looksLikeNumber = (name: string) => /(\d[\s-]?){9,}/.test(name);

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function rupees(n: number): string {
  const abs = Math.abs(n);
  return `${n < 0 ? '−' : ''}₹${(Number.isInteger(abs) ? inr : inr2).format(abs)}`;
}

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
/** "₹1.4L": for a calendar cell or a chart's axis. */
export const rupeesShort = (n: number) => `₹${compact.format(n).replace('T', 'K')}`;

/** "39,000.50" → 39000.5. null when it isn't a positive amount. */
export function parseAmount(s: string): number | null {
  const clean = s.replace(/[₹,\s]/g, '');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 && n <= 999_999_999_999 ? n : null;
}
