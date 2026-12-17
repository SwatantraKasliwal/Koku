import type { CalorieDay } from './notes.ts';
import { dateWords, titleOf } from './notes.ts';
import { addMonths, monthName, monthStart, shortDate, today } from './dates.ts';
import { singular } from './foodLine.ts';
import { balances, isLoan, loanText, readLoan, type Balance } from './loans.ts';
import { fold } from './loanWords.ts';
import { cardBalances, rupees, summarize, type CardBalance } from './money.ts';
import type { MoneySource, Note, Supplement, Transaction, WeightLog } from './types.ts';

// One search over notes, food, money, weight, people and cards. Everything is on the
// device, so it works offline.

export type Area = 'money' | 'food' | 'notes';

export interface Hit {
  key: string;
  area: Area;
  date: string;
  title: string;
  detail: string;
  figure?: string;
  /** The lines of a note, or the dishes of a day, that matched. */
  lines?: string[];
  open: { day?: string; note?: string };
}

interface Entry { text: string; hit: Omit<Hit, 'lines'>; parts?: string[]; tx?: Transaction; day?: CalorieDay }

export interface Data {
  notes: Note[]; days: Map<string, CalorieDay>; txs: Transaction[]; sources: MoneySource[]; supplements: Supplement[]; weights: WeightLog[];
}

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
/** Letters and digits only, with "1,500" as 1500, and a space before every word. */
const plain = (s: string) => ` ${fold(s).replace(/(\d),(?=\d)/g, '$1').replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').replace(/\.(?!\d)/g, ' ')} `;

/** A word counts at the start of one; longer ones also inside ("paneer" in "shahipaneer"). A number only whole: 500 is not 5000. */
const has = (text: string, w: string) => {
  if (!/^\d/.test(w)) return text.includes(` ${w}`) || ((w.length >= 4 || UNSPACED.test(w)) && text.includes(w));
  for (let i = text.indexOf(` ${w}`); i >= 0; i = text.indexOf(` ${w}`, i + 1)) if (!/\d/.test(text[i + 1 + w.length])) return true;
  return false;
};

/** Words for what a transaction is, beyond its own. */
const SAYS: Record<Transaction['type'], string> = {
  income: 'income received earned credit money', expense: 'expense spent paid bought debit money', card_payment: 'card bill payment money',
  lent: 'lent loan lend given owes udhar debt money', borrowed: 'borrowed loan owe taken udhar debt money',
  got_back: 'got back returned loan repaid settled money', paid_back: 'paid back returned loan repaid settled money',
};

export function buildIndex({ notes, days, txs, sources, supplements, weights }: Data): Entry[] {
  const name = new Map(sources.map(s => [s.id, s.name]));
  const noteTitle = new Map(notes.filter(n => n.type === 'normal').map(n => [n.id, titleOf(n)]));
  const supplement = new Map(supplements.map(s => [s.id, s.name]));
  const now = today();
  const out: Entry[] = [];

  for (const n of notes) {
    if (n.type !== 'normal') continue;
    out.push({
      text: plain(`${titleOf(n)}\n${n.content}\nnote ${dateWords(n.date)}`), parts: n.content.split('\n').map(l => l.trim()).filter(Boolean),
      hit: { key: n.id, area: 'notes', date: n.updatedAt, title: titleOf(n), detail: `Normal Note · ${shortDate(n.date)}`, open: { note: n.id } },
    });
  }
  for (const d of days.values()) {
    if (d.date > now || (!d.foods.length && !d.taken.length)) continue;
    const parts = [...d.foods.map(f => f.foodName ?? f.text), ...d.taken.map(l => supplement.get(l.supplementId) ?? '')].filter(Boolean);
    out.push({
      text: plain(`${dateWords(d.date)}\n${parts.join('\n')}\n${d.foods.map(f => f.text).join('\n')}\ncalories food nutrition kcal ${d.total.cal}`), parts, day: d,
      hit: { key: d.date, area: 'food', date: d.date, title: shortDate(d.date), detail: 'Calorie Tracking', figure: `${d.total.cal.toLocaleString('en-IN')} kcal`, open: { day: d.date } },
    });
  }
  for (const w of weights) out.push({
    text: plain(`weight body kg ${w.weightKg} ${dateWords(w.date)}`),
    hit: { key: w.id, area: 'food', date: w.date, title: `Weight ${w.weightKg} kg`, detail: shortDate(w.date), open: { day: w.date } },
  });
  for (const t of txs) {
    const loan = isLoan(t.type) ? loanText(t.type, t.person) : '';
    const from = t.fromNoteId && noteTitle.get(t.fromNoteId);
    const places = [t.sourceId, t.intoId, t.cardId].map(id => (id && name.get(id)) || '').filter(Boolean);
    out.push({
      text: plain([dateWords(t.date), t.description, loan, t.person ?? '', t.amount, SAYS[t.type], ...places, from ?? ''].join('\n')), tx: t,
      hit: {
        key: t.id, area: 'money', date: t.date, title: t.description || loan || (t.type === 'card_payment' ? 'Card bill' : t.type === 'income' ? 'Income' : 'Expense'),
        detail: [loan && t.description ? loan : '', places.join(' to '), shortDate(t.date), from ? `note “${from}”` : ''].filter(Boolean).join(' · '),
        figure: `${t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}${rupees(t.amount)}`, open: { day: t.date },
      },
    });
  }
  return out.sort((a, b) => (a.hit.date < b.hit.date ? 1 : a.hit.date > b.hit.date ? -1 : 0));
}

/** Words of a question that say nothing about what is looked for. */
const FILLER = new Set('how much many did do does i is was the a an of on in at for me my have has had what when where show find all total to with and'.split(' '));

/** "How much did I spend on petrol last month" → spent, petrol, november, 2026. */
export function queryWords(query: string): string[] {
  const now = today();
  const text = fold(query)
    .replace(/\bthis month\b/g, monthName(now)).replace(/\blast month\b/g, monthName(addMonths(monthStart(now), -1)))
    .replace(/\b(spend|spends|spending|expenses)\b/g, 'spent').replace(/\bowed\b/g, 'owe').replace(/\b(lend|lending)\b/g, 'lent').replace(/\b(borrow|borrowing)\b/g, 'borrowed');
  const all = plain(text).trim().split(/\s+/).filter(Boolean);
  const kept = all.filter(w => !FILLER.has(w));
  return (kept.length ? kept : all).map(singular);
}

export interface Answer { label: string; value: string; detail: string }
export interface Found { hits: Hit[]; counts: Record<Area, number>; answers: Answer[]; people: Balance[]; cards: CardBalance[] }

const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function search(index: Entry[], words: string[], data: Pick<Data, 'txs' | 'sources'>): Found {
  const found = index.filter(e => words.every(w => has(e.text, w)));
  const hits: Hit[] = [];
  const counts: Found['counts'] = { money: 0, food: 0, notes: 0 };
  const matched: Transaction[] = [];
  const recorded = new Set(data.txs.map(t => t.fromNoteId).filter(Boolean));
  let eaten = 0, kcal = 0, dayKcal = 0, dayCount = 0, noted = 0, notedLines = 0;
  const marks = (s: string) => { const p = plain(s); return words.some(w => has(p, w)); };

  for (const e of found) {
    counts[e.hit.area]++;
    if (e.tx) matched.push(e.tx);
    let lines: string[] | undefined;
    if (e.day) {
      dayKcal += e.day.total.cal; dayCount++;
      lines = e.parts!.filter(marks);
      for (const f of e.day.foods) if (marks(f.foodName ?? f.text)) { eaten++; kcal += f.calories ?? 0; }
    } else if (e.parts) {
      lines = e.parts.filter(marks);
      for (const l of lines) { const a = amountOf(l, recorded.has(e.hit.key)); if (a) { noted += a; notedLines++; } }
      if (lines[0] === e.hit.title) lines = lines.slice(1);
    }
    hits.push({ ...e.hit, lines: lines?.slice(0, 3).map(l => l.slice(0, 140)) });
  }

  const answers: Answer[] = [];
  const sum = summarize(matched, data.sources);
  const count = (type: Transaction['type']) => matched.filter(t => t.type === type).length;
  if (sum.expense) answers.push({ label: 'Spent', value: rupees(sum.expense), detail: times(count('expense'), 'entry', 'entries') });
  if (sum.income) answers.push({ label: 'Received', value: rupees(sum.income), detail: times(count('income'), 'entry', 'entries') });
  if (eaten) answers.push({ label: 'Eaten', value: `${Math.round(kcal).toLocaleString('en-IN')} kcal`, detail: times(eaten, 'time') });
  else if (dayCount) answers.push({ label: 'Eaten', value: `${dayKcal.toLocaleString('en-IN')} kcal`, detail: times(dayCount, 'day') });
  if (notedLines) answers.push({ label: 'In notes', value: rupees(Math.round(noted * 100) / 100), detail: times(notedLines, 'line') });

  const named = (s: string) => { const p = plain(s); return words.some(w => has(p, w)); };
  const about = words.some(w => /^(lent|borrowed|owe|loan|udhar|udhaar|debt)/.test(w));
  return {
    hits, counts, answers,
    people: balances(data.txs).filter(b => about && words.length === 1 ? true : named(b.person)),
    cards: cardBalances(data.txs, data.sources).filter(c => named(c.name)),
  };
}

/** Money written on a line of a note: only when it is marked as money, or the line tells of a loan. A loan already in Money counts there. */
function amountOf(line: string, recorded: boolean): number | null {
  const loan = readLoan(line);
  if (loan) return recorded ? null : loan.amount;
  const m = fold(line).match(/(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|₹|rs\b|rupees?\b)/);
  return m ? Number((m[1] ?? m[2]).replaceAll(',', '')) : null;
}
