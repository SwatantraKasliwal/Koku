import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, exactFood, resolved, ownFoods, isConfident, localSuggestions, foodKey, highlight, lineText, mergePortions, sameDish, startAmount, weighsIn } from '../src/lib/foodLine.ts';
import { COMMON_FOODS } from '../src/lib/commonFoods.ts';
import { computePlan, bodyError, sumDay } from '../src/lib/nutrition.ts';
import { balances, lineDates, notePeople, openLoans, readLoan, readLoans } from '../src/lib/loans.ts';
import { completed, completedEntry, detailFrom, forgetDetails, keepDetail, missingDetails } from '../src/lib/foodDetails.ts';
import { fromOff, fromUsda, searchWeb } from '../src/lib/webFood.ts';
import { finerTargets } from '../src/lib/nutrition.ts';
import { buildIndex, queryWords, search } from '../src/lib/search.ts';
import { summarize, cardBalances, parseAmount, rupees, looksLikeCardBill } from '../src/lib/money.ts';
import { runOf, toAsk, trackedDays } from '../src/lib/consistency.ts';
import { monthFigures, niceMax, type DayFigures } from '../src/lib/analysis.ts';
import { addMonths, daysOfMonth, firstOpenDay, openDay, addDays, today } from '../src/lib/dates.ts';
import { adherence, isDue, onDay, stopBefore } from '../src/lib/supplements.ts';
import { cardCycle, cycleOf } from '../src/lib/cards.ts';
import {
  goalFor, goalText, habitHistory, monthOfWeek, monthReport, percent, shownIn, statusOn, supplementDays, totals, trendOf,
  weekNote, weekOf, weekResult, weeksOfMonth, type HabitData,
} from '../src/lib/habits.ts';
import type { FoodEntry, MoneySource, Supplement, SupplementLog, Transaction, BodyDetails, Habit, HabitGoal, HabitState } from '../src/lib/types.ts';

import { readFileSync } from 'node:fs';
import { APP_VERSION, RELEASES } from '../src/lib/version.ts';

const none = new Map();
const stamp = { createdAt: '', updatedAt: '', deletedAt: null };

test('reads amounts the way people write them', () => {
  const cases: [string, number, string | null, string][] = [
    ['3 Boiled Eggs', 3, null, 'Boiled Eggs'],
    ['150g Chicken', 150, 'g', 'Chicken'],
    ['200 gm white rice', 200, 'g', 'white rice'],
    ['1 Banana', 1, null, 'Banana'],
    ['banana', 1, null, 'banana'],
    ['half cup of oats', 0.5, 'cup', 'oats'],
    ['a glass of milk', 1, 'glass', 'milk'],
    ['1/2 papaya', 0.5, null, 'papaya'],
    ['1 1/2 cups dal', 1.5, 'cup', 'dal'],
    ['chicken 150g', 150, 'g', 'chicken'],
    ['roti x2', 2, null, 'roti'],
    ['paneer - 100 g', 100, 'g', 'paneer'],
    ['2 slices brown bread', 2, 'piece', 'brown bread'],
    ['0.25kg curd', 0.25, 'kg', 'curd'],
    ['2 large eggs', 2, null, 'large eggs'],      // "l" must not read as litres
    ['2 gulab jamun', 2, null, 'gulab jamun'],    // nor "g" as grams
    ['cup of tea', 1, 'cup', 'tea'],
  ];
  for (const [text, qty, unit, name] of cases) assert.deepEqual(parseLine(text), { qty, unit, name }, text);
});

test('the brief\'s example page comes out as written', () => {
  const expected: [string, number, number, number, number][] = [
    ['3 Boiled Eggs', 234, 19, 2, 16],
    ['150g Chicken', 248, 46, 0, 5],
    ['200g White Rice', 260, 5, 57, 1],
    ['1 Banana', 105, 1, 27, 0],
  ];
  for (const [text, cal, p, c, f] of expected) {
    const food = exactFood(parseLine(text).name, none);
    assert.ok(food, text);
    const r = resolved(text, food);
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1.5, `${text}: ${a} vs ${b}`);
    near(r.calories, cal); near(r.protein, p); near(r.carbs, c); near(r.fat, f);
  }
});

test('a qualified food is never mistaken for the plain one', () => {
  for (const name of ['fried chicken', 'rice cake', 'egg curry', 'almond milk']) {
    assert.equal(exactFood(name, none), null, name);
  }
  assert.equal(isConfident('paneer tikka roll', { name: 'Paneer Tikka', per100: { cal: 1, protein: 0, carbs: 0, fat: 0 }, from: 'database' }), false);
  assert.equal(isConfident('eggs benedict', { name: 'Egg, Benedict', per100: { cal: 1, protein: 0, carbs: 0, fat: 0 }, from: 'database' }), true);
});

test('common foods: no name claimed twice, and calories agree with the macros', () => {
  const owner = new Map<string, string>();
  for (const f of COMMON_FOODS) {
    for (const a of f.aliases) {
      const k = foodKey(a);
      assert.ok(!owner.has(k) || owner.get(k) === f.name, `"${a}" is both ${owner.get(k)} and ${f.name}`);
      owner.set(k, f.name);
    }
    if (f.name === 'Beer') continue;   // calories from alcohol
    const est = f.per100.protein * 4 + f.per100.carbs * 4 + f.per100.fat * 9;
    assert.ok(Math.abs(est - f.per100.cal) <= Math.max(14, f.per100.cal * 0.17), `${f.name}: ${f.per100.cal} vs ${est.toFixed(0)}`);
  }
});

test('a corrected portion is remembered for next time', () => {
  const entry = {
    ...stamp, id: '1', noteId: 'n', text: '1 dosa', foodName: 'Plain dosa', grams: 120,
    per100: { cal: 200, protein: 4, carbs: 30, fat: 6 }, calories: 240, protein: 0, carbs: 0, fat: 0, status: 'ok',
  } as FoodEntry;
  const own = ownFoods([entry]);
  const r = resolved('2 dosas', exactFood('dosas', own)!);
  assert.equal(r.grams, 240);
  assert.equal(r.calories, 480);
  assert.equal(resolved('50g dosa', exactFood('dosa', own)!).calories, 100);
  assert.equal(localSuggestions('dos', own)[0].from, 'yours');
});

const body: BodyDetails = {
  sex: 'male', age: 28, heightCm: 175, weightKg: 72, targetWeightKg: 72, activityLevel: 1.55, trainingDays: 0, goal: 'maintain',
};
test('targets match Thali when training days add nothing', () => {
  // Thali's computeTargets for the same inputs.
  const { cal, protein, carbs, fat } = computePlan(body);
  assert.deepEqual({ cal, protein, carbs, fat }, { cal: 2600, protein: 101, carbs: 374, fat: 78 });
});
test('training days raise protein, never calories', () => {
  const p = computePlan({ ...body, trainingDays: 6 });
  assert.equal(p.cal, 2600);
  assert.equal(p.protein, 130);
});
test('a cut stops at the safe minimum, and weeks follow the real deficit', () => {
  const small: BodyDetails = { ...body, sex: 'female', age: 60, heightCm: 150, weightKg: 50, targetWeightKg: 45, activityLevel: 1.2, goal: 'cut' };
  assert.ok(computePlan(small).floored);
  assert.equal(computePlan({ ...body, goal: 'cut', targetWeightKg: 67 }).weeks, 12);
  assert.match(bodyError({ ...body, goal: 'cut', targetWeightKg: 80 })!, /below/);
  assert.equal(bodyError(body), null);
});
test('unresolved lines add nothing to the day', () => {
  const e = { calories: null, protein: null, carbs: null, fat: null } as FoodEntry;
  assert.deepEqual(sumDay([e, { ...e, calories: 100.4 }]), { cal: 100, protein: 0, carbs: 0, fat: 0, fibre: 0, sat: 0, unsat: 0, unsplit: 0 });
});

const src = (id: string, kind: MoneySource['kind'], name: string): MoneySource => ({ ...stamp, id, kind, name, archived: false, creditLimit: null, renewalDay: null, billingDay: null });
const sources = [src('sal', 'income', 'Salary'), src('free', 'income', 'Freelancing'), src('bank', 'account', 'Bank'), src('cc', 'card', 'Credit Card')];
const t = (amount: number, description: string, type: Transaction['type'], sourceId: string, cardId: string | null = null): Transaction =>
  ({ ...stamp, id: description, noteId: 'n', date: '2026-12-17', amount, description, type, sourceId, cardId });
const page = [
  t(39000, 'Monthly Salary', 'income', 'sal'), t(5000, 'Freelance Project', 'income', 'free'),
  t(9000, 'House Rent', 'expense', 'bank'), t(3000, 'Mobile EMI', 'expense', 'cc'), t(500, 'Groceries', 'expense', 'bank'),
];

test('the brief\'s example ledger adds up', () => {
  const s = summarize(page, sources);
  assert.deepEqual([s.income, s.expense, s.net, s.cardSpend], [44000, 12500, 31500, 3000]);
  assert.deepEqual(s.incomeBySource[0], { name: 'Salary', amount: 39000 });
});
test('paying the card bill is not a second expense', () => {
  const after = [...page, t(3000, 'Card bill', 'card_payment', 'bank', 'cc')];
  assert.equal(summarize(after, sources).expense, 12500);
  assert.equal(summarize(after, sources).net, 31500);
  assert.equal(cardBalances(page, sources)[0].owed, 3000);
  assert.equal(cardBalances(after, sources)[0].owed, 0);
});
test('a refund to the card is income and lowers what it is owed', () => {
  const back = { ...t(1000, 'Refund', 'income', 'sal'), intoId: 'cc' };
  const s = summarize([...page, back], sources);
  assert.deepEqual([s.income, s.net], [45000, 32500]);
  assert.deepEqual(s.incomeByPlace, [{ name: 'Not noted', amount: 44000 }, { name: 'Credit Card', amount: 1000 }]);
  assert.deepEqual(summarize(page, sources).incomeByPlace, []);
  assert.equal(cardBalances([...page, back], sources)[0].owed, 2000);
});
test('a refund comes off this cycle first, then the bill, and off a past cycle once', () => {
  const card = { ...src('cc', 'card', 'Credit Card'), renewalDay: 5, billingDay: 5 };
  const on = (date: string, x: Transaction) => ({ ...x, date });
  const spend = [on('2026-11-20', t(3000, 'TV', 'expense', 'cc')), on('2026-12-10', t(500, 'Shoes', 'expense', 'cc'))];
  const back = (date: string, n: number) => on(date, { ...t(n, 'Refund', 'income', 'sal'), intoId: 'cc' });
  const at = (...more: Transaction[]) => { const c = cardCycle(card, [...spend, ...more], '2026-12-17')!; return [c.spent, c.last.spent, c.due]; };
  assert.deepEqual(at(), [500, 3000, 3000]);
  assert.deepEqual(at(back('2026-12-12', 200)), [300, 3000, 3000]);
  assert.deepEqual(at(back('2026-12-12', 700)), [0, 3000, 2800]);
  assert.deepEqual(at(back('2026-11-25', 1000)), [500, 2000, 2000]);
});
test('paise add exactly', () => {
  assert.equal(summarize([t(0.1, 'a', 'expense', 'bank'), t(0.2, 'b', 'expense', 'bank')], sources).expense, 0.3);
});
test('amounts and bill wording', () => {
  assert.equal(parseAmount('₹39,000.50'), 39000.5);
  for (const bad of ['', '0', '-5', '1.234', 'abc', '.']) assert.equal(parseAmount(bad), null, bad);
  assert.equal(rupees(1234567), '₹12,34,567');
  assert.equal(rupees(-12.5), '−₹12.50');
  const cards = [src('x', 'card', 'HDFC')];
  assert.ok(looksLikeCardBill('Credit card bill', cards) && looksLikeCardBill('HDFC payment', cards));
  assert.ok(!looksLikeCardBill('Electricity bill', cards) && !looksLikeCardBill('Birthday card', cards));
});

const supplement = (over: Partial<Supplement> = {}): Supplement =>
  ({ ...stamp, id: 's', name: 'Creatine', dose: '5 g', nutrition: null, startDate: '2026-12-10', endDate: null, ...over });
const tick = (date: string): SupplementLog => ({ ...stamp, id: date, supplementId: 's', date, dose: '5 g', nutrition: null });

test('a supplement is due every day from the day it is added, never before', () => {
  const s = supplement();
  assert.deepEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2027-06-01'].map(d => isDue(s, d)), [false, true, true, true]);
});
test('a stopped supplement leaves the past as it was', () => {
  const s = supplement({ endDate: stopBefore('2026-12-15') });
  assert.equal(isDue(s, '2026-12-14'), true);
  assert.equal(isDue(s, '2026-12-15'), false);
  assert.equal(isDue(supplement({ endDate: stopBefore('2026-12-10') }), '2026-12-10'), false);
  assert.equal(onDay([s], [tick('2026-12-15')], '2026-12-15').length, 1);
  assert.deepEqual(adherence([s], ['2026-12-10', '2026-12-12', '2026-12-20'].map(tick), daysOfMonth('2026-12-01')), [{ name: 'Creatine', taken: 2, due: 5 }]);
});
test('a taken supplement adds its own nutrition to the day', () => {
  const whey = { ...tick('2026-12-10'), nutrition: { cal: 128, protein: 25, carbs: 2, fat: 1 } };
  assert.deepEqual(sumDay([{ calories: 100, protein: 1, carbs: 1, fat: 1 } as FoodEntry], [whey, tick('2026-12-10')]), { cal: 228, protein: 26, carbs: 3, fat: 2, fibre: 0, sat: 0, unsat: 0, unsplit: 2 });
});

const figures = (cal: number, target = 2000): DayFigures =>
  ({ total: { cal, protein: cal / 20, carbs: 0, fat: 0 }, targets: { cal: target, protein: 100, carbs: 0, fat: 0 } });
test('a month counts days over, within and missed', () => {
  const all = new Map([['2026-12-03', figures(2300)], ['2026-12-04', figures(2000)], ['2026-12-06', figures(1500)], ['2026-12-07', figures(2100)], ['2026-12-08', figures(0)]]);
  const m = monthFigures(all, '2026-12-01', '2026-12-10');
  assert.deepEqual([m.over, m.within, m.logged, m.missed], [2, 2, 4, 3]);    // missed: 5, 8, 9. Not 1-2 (before the first), nor today
  assert.equal(m.overBy, 200);
  assert.equal(m.average.cal, 1975);
  assert.deepEqual(m.highest, { date: '2026-12-03', cal: 2300 });
  assert.deepEqual(['2026-12-01', '2026-12-05', '2026-12-10', '2026-12-11'].map(d => m.days.find(x => x.date === d)!.verdict), ['before', 'missed', 'open', 'future']);
  assert.equal(monthFigures(new Map(), '2026-12-01', '2026-12-10').missed, 0);
});
test('streaks: today may still be open, gaps break the run, a fast does not', () => {
  const written = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-08', '2026-12-09'];
  const all = new Set(written);
  assert.deepEqual(runOf(all, '2026-12-10'), { current: 2, best: 4, since: '2026-12-08' });
  assert.deepEqual(runOf(all, '2026-12-11'), { current: 0, best: 4, since: null });
  const marks = new Map([['2026-12-10', 'none'], ['2026-12-07', 'forgot']] as const);
  assert.deepEqual(runOf(trackedDays(written, marks), '2026-12-11'), { current: 3, best: 4, since: '2026-12-08' });
  // Asked about, latest first: empty, unexplained, inside the week, after tracking began.
  assert.deepEqual(toAsk(all, marks, '2026-12-11', '2026-12-04'), ['2026-12-06', '2026-12-05', '2026-12-04']);
  assert.deepEqual(toAsk(new Set(['2026-12-09']), new Map(), '2026-12-11', '2026-12-04'), ['2026-12-10']);
  assert.deepEqual(toAsk(all, new Map(), '2026-12-30', '2026-12-23'), []);
  const m = monthFigures(new Map(written.map(d => [d, figures(1000)] as const)), '2026-12-01', '2026-12-11', new Set(['2026-12-10']));
  assert.deepEqual([m.logged, m.fasted, m.missed], [4, 1, 5]);
});
test('trackers open today and the seven days before it, nothing else', () => {
  const t = today();
  assert.equal(openDay(addDays(t, 1)), t);
  assert.equal(openDay(addDays(t, -7)), addDays(t, -7));
  assert.equal(openDay(addDays(t, -8)), firstOpenDay());
  assert.equal(openDay(), t);
});
test('months and chart tops', () => {
  assert.equal(addMonths('2026-01-31', -1), '2025-12-01');
  assert.equal(daysOfMonth('2028-02-01').length, 29);
  assert.deepEqual([0, 7, 2300, 3001].map(niceMax), [1, 8, 2500, 4000]);
});

test('every release has notes, and package.json agrees on the version', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, APP_VERSION);
  assert.ok(RELEASES[0].notes.length > 0);
});

const eaten = (text: string, foodName: string, grams: number, per100 = { cal: 130, protein: 2.7, carbs: 28, fat: 0.3 }): FoodEntry => {
  const x = (n: number) => Math.round(n * grams) / 100;
  return { ...stamp, id: text, noteId: 'n', text, foodName, grams, per100, calories: x(per100.cal), protein: x(per100.protein), carbs: x(per100.carbs), fat: x(per100.fat), status: 'ok' };
};
test('rice twice is one line of 400 g; fried rice stays its own', () => {
  const rice = eaten('200 g Rice', 'Rice', 200);
  assert.equal(sameDish([rice], 'rice'), rice);
  for (const other of ['Fried rice', 'Rice, raw', 'Brown rice', 'Rice cake']) assert.equal(sameDish([rice], other), undefined, other);
  const m = mergePortions(rice, rice, 'Rice');
  assert.deepEqual([m.text, m.grams, m.calories, m.per100], ['400 g Rice', 400, 520, rice.per100]);
});
test('merging different units or numbers keeps the totals exact', () => {
  const m = mergePortions(eaten('1 cup Rice', 'Rice', 160), eaten('100 g Rice', 'Rice', 100, { cal: 150, protein: 3, carbs: 30, fat: 1 }), 'Rice');
  assert.deepEqual([m.text, m.grams, m.calories], ['260 g Rice', 260, 358]);
  assert.ok(Math.abs(m.per100!.cal * 2.6 - 358) < 0.01);
  assert.equal(mergePortions(eaten('2 Boiled egg', 'Boiled egg', 100), eaten('1 Boiled egg', 'Boiled egg', 50), 'Boiled egg').text, '3 Boiled egg');
});
test('a kept line reads back as the same amount and name', () => {
  for (const [qty, unit, name] of [[200, 'g', 'Rice'], [3, 'piece', 'Boiled egg'], [1, 'piece', 'Cup noodles'], [2, 'cup', 'Dal'], [1, 'piece', '7 Up'], [0.5, 'plate', 'Biryani']] as const) {
    const p = parseLine(lineText({ qty, unit }, name));
    assert.deepEqual([p.qty, p.unit ?? 'piece', p.name], [qty, unit, name], lineText({ qty, unit }, name));
  }
});
test('the amount starts from what was typed, then last time, then a sensible one', () => {
  const own = ownFoods([eaten('250 g Poha', 'Poha', 250)]);
  assert.deepEqual(startAmount('80g poha', exactFood('poha', own)), { qty: 80, unit: 'g' });
  assert.deepEqual(startAmount('poha', exactFood('poha', own)), { qty: 250, unit: 'g' });
  assert.deepEqual(startAmount('egg', exactFood('egg', none)), { qty: 50, unit: 'g' });
  assert.deepEqual(startAmount('2 eggs', exactFood('egg', none)), { qty: 2, unit: 'piece' });
  assert.deepEqual(startAmount('something', null, 'oz'), { qty: 3.53, unit: 'oz' });
  assert.equal(weighsIn(none), 'g');
  assert.deepEqual(startAmount('something', null), { qty: 100, unit: 'g' });
});
test('typed letters are marked at the start of words', () => {
  assert.deepEqual(highlight('Butter Chicken', 'chi').filter(p => p.hit).map(p => p.text), ['Chi']);
  assert.equal(highlight('Butter Chicken', 'but ch').map(p => p.text).join(''), 'Butter Chicken');
});

test('a billing cycle renews on its date, also in short months', () => {
  assert.deepEqual(cycleOf(5, '2026-12-17'), { start: '2026-12-05', end: '2027-01-04', next: '2027-01-05' });
  assert.deepEqual(cycleOf(20, '2026-12-17'), { start: '2026-11-20', end: '2026-12-19', next: '2026-12-20' });
  assert.equal(cycleOf(17, '2026-12-17').start, '2026-12-17');
  assert.deepEqual(cycleOf(31, '2026-02-28'), { start: '2026-02-28', end: '2026-03-30', next: '2026-03-31' });
  assert.deepEqual(cycleOf(30, '2026-03-01'), { start: '2026-02-28', end: '2026-03-29', next: '2026-03-30' });
});
test('a card shows this cycle, the last one, and what is still due', () => {
  const card = { ...src('cc', 'card', 'HDFC'), creditLimit: 50000, billingDay: 5 };
  const on = (date: string, amount: number, over: Partial<Transaction> = {}): Transaction => ({ ...t(amount, date, 'expense', 'cc'), date, ...over });
  const spent = [on('2026-11-04', 100), on('2026-11-05', 2000), on('2026-12-04', 3000.5), on('2026-12-05', 700), on('2026-12-10', 50, { sourceId: 'bank' })];
  const c = cardCycle(card, spent, '2026-12-17')!;
  assert.deepEqual([c.spent, c.last.spent, c.due, c.next], [700, 5000.5, 5100.5, '2027-01-05']);
  const pay = (amount: number) => on('2026-12-08', amount, { type: 'card_payment', sourceId: 'bank', cardId: 'cc' });
  assert.equal(cardCycle(card, [...spent, pay(100)], '2026-12-17')!.due, 5000.5);
  assert.equal(cardCycle(card, [...spent, pay(5100.5)], '2026-12-17')!.due, 0);
  // On the next billing date this cycle's spending becomes the bill and the count restarts.
  const later = cardCycle(card, [...spent, pay(5100.5)], '2027-01-05')!;
  assert.deepEqual([later.spent, later.last.spent, later.due], [0, 700, 700]);
  assert.equal(cardCycle({ ...card, billingDay: null }, spent, '2026-12-17'), null);
});
test('the limit renews on one date and the bill comes on another', () => {
  const card = { ...src('cc', 'card', 'HDFC'), creditLimit: 50000, renewalDay: 1, billingDay: 5 };
  const buy = (date: string, amount: number): Transaction => ({ ...t(amount, date, 'expense', 'cc'), date });
  const txs = [buy('2026-12-20', 4000), buy('2027-01-02', 300)];
  const at = (day: string, list = txs) => { const c = cardCycle(card, list.filter(x => x.date <= day), day)!; return [c.spent, c.due, c.billDate, c.remind]; };
  assert.deepEqual(at('2026-12-31'), [4000, 0, '2026-12-05', false]);
  assert.deepEqual(at('2027-01-03'), [300, 4000, '2027-01-05', false]);      // renewed, bill not here yet
  assert.deepEqual(at('2027-01-05'), [300, 4000, '2027-01-05', true]);
  assert.deepEqual(at('2027-02-02'), [0, 4300, '2027-02-05', true]);         // January's bill was never paid
  const paid = { ...buy('2027-01-06', 4000), type: 'card_payment' as const, sourceId: 'bank', cardId: 'cc' };
  assert.deepEqual(at('2027-01-07', [...txs, paid]), [300, 0, '2027-01-05', false]);
  // Billing earlier in the month than the renewal: the bill comes the month after.
  assert.equal(cardCycle({ ...card, renewalDay: 20, billingDay: 10 }, txs, '2026-12-25')!.billDate, '2027-01-10');
});

const SAID: [string, string][] = [
['Lent 500 to Rahul','lent|500|Rahul'],['lent rahul 500','lent|500|Rahul'],['I lent ₹1,500.50 to Rahul Sharma for lunch','lent|1500.5|Rahul Sharma'],['gave 2k to mom','lent|2000|Mom'],
['Rahul borrowed 500','lent|500|Rahul'],['Rahul borrowed 500 from me','lent|500|Rahul'],['Rahul owes me 500','lent|500|Rahul'],['Borrowed Rs. 5000 from Priya yesterday','borrowed|5000|Priya'],
['Priya lent me 300','borrowed|300|Priya'],['I owe Amit 250','borrowed|250|Amit'],['took loan of 2 lakh from HDFC','borrowed|200000|HDFC'],['took 500 from rahul','borrowed|500|Rahul'],
['Got 500 back from Rahul','got_back|500|Rahul'],['Rahul paid me back 500','got_back|500|Rahul'],['Rahul returned 500','got_back|500|Rahul'],['returned 500 to Rahul','paid_back|500|Rahul'],['Paid back 1.5k to Priya','paid_back|1500|Priya'],['paid Priya back 200','paid_back|200|Priya'],['Rahul paid back 200','got_back|200|Rahul'],
['rahul ko 500 udhar diya','lent|500|Rahul'],['Rahul ko 500 diye','lent|500|Rahul'],['rahul se 500 udhar liya','borrowed|500|Rahul'],['rahul ne 500 wapas kiye','got_back|500|Rahul'],['rahul ko 500 wapas diye','paid_back|500|Rahul'],['rahul ne mujhe 500 udhar diye','borrowed|500|Rahul'],['udhar 500 diya amit ko','lent|500|Amit'],
['राहुल को ५०० उधार दिए','lent|500|राहुल'],['राहुल से 500 रुपये उधार लिए','borrowed|500|राहुल'],['राहुल ने 500 वापस किए','got_back|500|राहुल'],
['Le presté 500 a Juan','lent|500|Juan'],['Juan me prestó 500','borrowed|500|Juan'],['J\'ai prêté 500 à Marie','lent|500|Marie'],['Emprestei 500 para João','lent|500|João'],['500 an Max geliehen','borrowed|500|Max'],['Geliehen von Max 500','borrowed|500|Max'],
['одолжил 500 Ивану','lent|500|Ивану'],['借给小明500','lent|500|小明'],['跟小明借了500','borrowed|500|小明'],['田中さんに5000貸した','lent|5000|田中'],['田中さんから5000円借りた','borrowed|F|田中'],['철수에게 5000 빌려줬다','lent|5000|철수'],
['pinjam 500 dari Budi','borrowed|500|Budi'],['أقرضت أحمد 500','lent|500|أحمد'],['ধার দিলাম 500 রহিম','lent|500|রহিম'],
['Lent $50 to Sam','lent|F|Sam'],['lent 500/- to ravi on 12 dec','lent|500|Ravi'],['On 12 Dec lent Ravi 700','lent|700|Ravi'],
['borrowed 3 books from library','-'],['Meeting at 5pm with Rahul','-'],['Rent 9000','-'],['did not lend 500 to X','-'],['Buy 2 milk','-'],['phone 9876543210 Rahul','-'],['calendar 2026','-'],['blend 500 ml','-'],['Silent 500','-'],['Dinner 500, lent to Rahul','lent|500|Rahul'],
['Repaid 4000 loan to SBI','paid_back|4000|SBI'],['settled 300 with Neha','paid_back|300|Neha'],['Lent my brother 1000','lent|1000|Brother'],['received 700 back from amit','got_back|700|Amit']];
test('loans are read from a line, in many languages', () => {
  for (const [line, want] of SAID) {
    const l = readLoan(line);
    assert.equal(l ? `${l.kind}|${l.amount ?? 'F'}|${l.person}` : '-', want, line);
  }
});
test('a heading makes loans of the lines under it', () => {
  assert.deepEqual(readLoans('Trip\n\nLent:\nRahul 500\n- Priya 1,200\n\nMilk 40\nBorrowed from Amit 300').map(l => [l.kind, l.amount, l.person]),
    [['lent', 500, 'Rahul'], ['lent', 1200, 'Priya'], ['borrowed', 300, 'Amit']]);
});
const loan = (type: Transaction['type'], amount: number, person: string, sourceId = 'bank'): Transaction => ({ ...t(amount, '', type, sourceId), id: `${type}${amount}${person}`, person });
test('a note offers only what Money does not have, or has otherwise', () => {
  const loans = readLoans('Lent 500 to Rahul\nLent 500 to Rahul\nBorrowed 300 from Priya');
  assert.equal(openLoans(loans, []).length, 3);
  const open = openLoans(loans, [loan('lent', 500, 'Rahul'), loan('borrowed', 200, 'priya')]);
  assert.deepEqual(open.map(o => [o.loan.kind, o.was?.amount]), [['lent', undefined], ['borrowed', 200]]);
});
test('loans leave income and expenses alone, and balance per person', () => {
  const txs = [...page, loan('lent', 500, 'Rahul'), loan('got_back', 200, 'rahul'), loan('borrowed', 1000, 'Priya'), loan('lent', 50, 'Amit'), loan('got_back', 50, 'Amit')];
  const s = summarize(txs, sources);
  assert.deepEqual([s.income, s.expense, s.net], [44000, 12500, 31500]);
  assert.deepEqual(balances(txs).map(b => [b.person, b.amount]), [['Priya', -1000], ['Rahul', 300]]);
  assert.equal(cardBalances([...page, loan('lent', 700, 'Rahul', 'cc')], sources)[0].owed, 3700);
  assert.equal(cardBalances([...page, loan('got_back', 700, 'Rahul', 'cc')], sources)[0].owed, 2300);
});
test('search finds everything, and adds it up', () => {
  const note = { ...stamp, id: 'n1', type: 'normal' as const, title: 'Trip', content: 'Taxi Rs 400\nHotel booked', date: '2026-12-01', targets: null };
  const foods = [eaten('200 g Rice', 'Rice', 200), eaten('100 g Fried rice', 'Fried rice', 100)];
  const day = { date: '2026-12-10', foods, taken: [], total: { cal: 390, protein: 8, carbs: 84, fat: 1 }, targets: null };
  const data = { notes: [note], days: new Map([[day.date, day]]), txs: [...page, loan('lent', 500, 'Rahul')], sources, supplements: [], weights: [] };
  const index = buildIndex(data);
  const find = (q: string) => search(index, queryWords(q), data);
  assert.deepEqual(find('rice').answers.map(a => [a.label, a.value, a.detail]), [['Eaten', '390 kcal', '2 times']]);
  assert.deepEqual(find('how much did I spend on rent').answers.map(a => a.value), ['₹9,000']);
  assert.deepEqual([find('rahul').people[0].amount, find('rahul').hits.length], [500, 1]);
  assert.deepEqual(find('taxi').hits.map(h => [h.title, h.lines]), [['Trip', ['Taxi Rs 400']]]);
  assert.equal(find('taxi').answers[0].value, '₹400');
  assert.equal(find('39,000').hits[0].title, 'Monthly Salary');
  assert.equal(find('credit card').cards[0].owed, 3000);
  assert.equal(find('500').hits.some(h => h.title === 'Freelance Project'), false);
  assert.equal(find('10 december').hits[0].area, 'food');
  assert.equal(find('zzz').hits.length, 0);
});

// ─── Weekly Rhythm ──────────────────────────────────────────────────────────

const habit = (id: string, startDate = '2026-11-30', link: Habit['link'] = null): Habit =>
  ({ ...stamp, id, name: id, description: '', category: 'fitness', startDate, link });
const goal = (habitId: string, weekStart: string, target: number, weekdays = 0): HabitGoal =>
  ({ ...stamp, id: `${habitId}${weekStart}`, habitId, weekStart, target, weekdays });
const state = (habitId: string, date: string, status: HabitState['status']): HabitState => ({ ...stamp, id: `${habitId}${date}`, habitId, date, status });
const rhythm = (h: Habit, goals: HabitGoal[], days: Record<string, 'done' | 'rest'> = {}, states: HabitState[] = [], auto: string[] = []): HabitData =>
  ({ habit: h, goals, states, logs: new Map(Object.entries(days)), auto: new Set(auto) });
const doneOn = (...dates: string[]) => Object.fromEntries(dates.map(d => [d, 'done' as const]));
// The week of 14 December 2026, looked at once it is over.
const W = '2026-12-14', AFTER = '2026-12-22';
const dec = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;

test('weeks run Monday to Sunday, and belong to the month of their Thursday', () => {
  assert.equal(weekOf('2026-12-22'), '2026-12-21');
  assert.equal(weekOf('2026-12-27'), '2026-12-21');
  assert.equal(weekOf('2026-12-21'), '2026-12-21');
  assert.deepEqual(weeksOfMonth('2026-12-01'), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  assert.equal(weeksOfMonth('2027-01-01')[0], '2027-01-04');
  assert.equal(monthOfWeek('2026-11-30'), '2026-12-01');
  assert.deepEqual([goalText(5, 0), goalText(1, 0), goalText(7, 0), goalText(3, 0b10101), goalText(7, 127)],
    ['5 times a week', 'Once a week', 'Every day', 'Mon, Wed, Fri', 'Every day']);
});

test('goal, achieved and net: the register\'s own example', () => {
  const rows = [
    rhythm(habit('Workout'), [goal('Workout', '2026-11-30', 5)], doneOn(dec(14), dec(15), dec(16), dec(18), dec(19))),
    rhythm(habit('Reading'), [goal('Reading', '2026-11-30', 7)], doneOn(dec(14), dec(15), dec(16), dec(17), dec(18), dec(19))),
    rhythm(habit('Walking'), [goal('Walking', '2026-11-30', 7)], doneOn(...[14, 15, 16, 17, 18, 19, 20].map(dec))),
    rhythm(habit('Meditation'), [goal('Meditation', '2026-11-30', 4)], doneOn(dec(14), dec(15), dec(16), dec(17), dec(20))),
  ];
  const r = rows.map(d => weekResult(d, W, AFTER));
  assert.deepEqual(r.map(x => [x.goal, x.achieved, x.net]), [[5, 5, 0], [7, 6, -1], [7, 7, 0], [4, 5, 1]]);
  assert.equal(r[3].rate, 1.25);
  assert.equal(r[1].days[6].state, 'empty');          // any days will do: not one missed day
  const t = totals(r);
  // Meditation's extra one doesn't make up for Reading's missing one.
  assert.deepEqual([t.goal, t.achieved, t.capped, t.met, t.entries, t.remaining], [23, 23, 22, 3, 4, 1]);
  assert.equal(percent(t.rate), '96%');
});

test('days before the start, rest days and paused days ask nothing', () => {
  // Began on Thursday: four days left, so a goal of 5 asks 4.
  assert.equal(weekResult(rhythm(habit('h', dec(17)), [goal('h', W, 5)]), W, AFTER).goal, 4);
  assert.equal(weekResult(rhythm(habit('h', dec(17)), [goal('h', W, 5)]), W, AFTER).days[0].state, 'before');
  // Every day, with two rest days: five asked, and the rest days are not misses.
  const rested = weekResult(rhythm(habit('h'), [goal('h', '2026-11-30', 7)], { [dec(19)]: 'rest', [dec(20)]: 'rest' }), W, AFTER);
  assert.deepEqual([rested.goal, rested.days[5].state, rested.days[6].state], [5, 'rest', 'rest']);
  // A goal of 5 never needs to shrink for two rest days in a week of seven.
  assert.equal(weekResult(rhythm(habit('h'), [goal('h', '2026-11-30', 5)], { [dec(19)]: 'rest', [dec(20)]: 'rest' }), W, AFTER).goal, 5);
  // Paused from Wednesday, back on Saturday: Mon, Tue, Sat, Sun active.
  const paused = rhythm(habit('h'), [goal('h', '2026-11-30', 5)], {}, [state('h', dec(16), 'paused'), state('h', dec(19), 'active')]);
  const p = weekResult(paused, W, AFTER);
  assert.deepEqual([p.goal, p.days[2].state, p.days[5].state], [4, 'inactive', 'empty']);
  assert.equal(statusOn(paused.states, dec(17)), 'paused');
  assert.equal(statusOn(paused.states, dec(10)), 'active');
  // Archived for the whole week: not on its register.
  const gone = weekResult(rhythm(habit('h'), [goal('h', '2026-11-30', 5)], {}, [state('h', dec(1), 'archived')]), W, AFTER);
  assert.deepEqual([gone.goal, shownIn(gone)], [0, false]);
  assert.equal(totals([gone]).rate, null);
});

test('chosen days: a missed one shows, a day off is no miss, an extra day still counts', () => {
  const mwf = rhythm(habit('h'), [goal('h', '2026-11-30', 3, 0b10101)], doneOn(dec(14), dec(15)));
  const r = weekResult(mwf, W, AFTER);
  assert.deepEqual(r.days.map(c => c.state), ['done', 'done', 'missed', 'off', 'missed', 'off', 'off']);
  assert.deepEqual([r.goal, r.achieved, r.net], [3, 2, -1]);
  // The current week: today is open, later days to come.
  const now = weekResult(mwf, '2026-12-21', '2026-12-23');
  assert.deepEqual(now.days.map(c => c.state).slice(0, 5), ['missed', 'off', 'open', 'off', 'future']);
  assert.equal(now.finished, false);
  assert.equal(weekNote(now, '2026-12-23'), '3 to go · 2 days left');
});

test('a new goal holds from its week on; earlier weeks keep theirs', () => {
  const d = rhythm(habit('h'), [goal('h', '2026-11-30', 3), goal('h', W, 6)]);
  assert.equal(goalFor(d.goals, '2026-12-07')?.target, 3);
  assert.equal(goalFor(d.goals, W)?.target, 6);
  assert.equal(goalFor(d.goals, '2026-11-23'), null);
  assert.equal(weekResult(d, '2026-12-07', AFTER).goal, 3);
  assert.equal(weekResult(d, '2026-11-23', AFTER).days[0].state, 'before');
});

test('a day done elsewhere in the app counts once, ticked or not', () => {
  const d = rhythm(habit('h', '2026-11-30', 'food'), [goal('h', '2026-11-30', 7)], doneOn(dec(15)), [], [dec(14), dec(15)]);
  const r = weekResult(d, W, AFTER);
  assert.equal(r.achieved, 2);
  assert.deepEqual([r.days[0].auto, r.days[1].auto], [true, false]);
  const supplements: Supplement[] = [
    { ...stamp, id: 'a', name: 'A', dose: '', nutrition: null, startDate: dec(1), endDate: null },
    { ...stamp, id: 'b', name: 'B', dose: '', nutrition: null, startDate: dec(10), endDate: null },
  ];
  const log = (supplementId: string, date: string): SupplementLog => ({ ...stamp, id: supplementId + date, supplementId, date, dose: '', nutrition: null });
  assert.deepEqual([...supplementDays(supplements, [log('a', dec(5)), log('a', dec(12)), log('a', dec(13)), log('b', dec(13))])].sort(), [dec(5), dec(13)]);
});

test('the month: rate, ranking, new and stopped habits, trend', () => {
  const walk = rhythm(habit('Walking'), [goal('Walking', '2026-11-30', 7)], doneOn(...Array.from({ length: 20 }, (_, i) => dec(i + 1))));
  const read = rhythm(habit('Reading'), [goal('Reading', '2026-11-30', 4)], doneOn(dec(1), dec(8), dec(9), dec(15), dec(16), dec(17)));
  const yoga = rhythm(habit('Yoga', dec(9)), [goal('Yoga', dec(7), 2)], doneOn(dec(10), dec(16), dec(17), dec(18)), [state('Yoga', dec(19), 'paused')]);
  const m = monthReport([walk, read, yoga], '2026-12-01', AFTER);
  assert.deepEqual(m.counted, ['2026-11-30', '2026-12-07', '2026-12-14']);
  assert.equal(m.partial, false);
  assert.deepEqual(m.ranking.map(r => [r.habit.name, Math.round(r.rate * 100)]), [['Walking', 95], ['Yoga', 75], ['Reading', 50]]);
  assert.deepEqual(m.introduced.map(i => [i.habit.name, i.status]), [['Yoga', 'paused']]);
  assert.deepEqual(m.stopped.map(s => [s.habit.name, s.status, s.lastActive, s.days]), [['Yoga', 'paused', dec(18), 10]]);
  assert.equal(m.habits, 3);
  assert.equal(m.weeks.length, 4);
  assert.equal(m.weeks[3].finished, false);
  assert.equal(m.trend, 'up');
  assert.deepEqual([trendOf([0.9, 0.6]), trendOf([0.7, 0.72]), trendOf([0.5])], ['down', 'steady', null]);
  // Nothing finished yet this month: the current week alone, marked as so far.
  assert.equal(monthReport([walk], '2027-01-01', '2027-01-06').partial, true);
  assert.equal(monthReport([walk], '2027-02-01', '2027-01-06').weeks.length, 0);
});

test('one habit over its life', () => {
  const d = rhythm(habit('h', dec(1)), [goal('h', '2026-11-30', 2)], doneOn(dec(1), dec(2), dec(8), dec(16)), [state('h', dec(20), 'archived')]);
  const h = habitHistory(d, AFTER);
  assert.equal(h.weeks.length, 4);
  assert.equal(h.done, 4);
  assert.equal(h.status, 'archived');
  assert.equal(h.activeDays, 19);
  assert.equal(percent(h.overall.rate), '67%');           // 2 + 1 + 1 of 2 + 2 + 2
  assert.deepEqual(h.months.map(x => x.month), ['2026-12-01']);
});

test('every tour step points at something on a page', async () => {
  const { TOURS, TOUR_IDS, isTourId } = await import('../src/lib/tours.ts');
  const { readdirSync } = await import('node:fs');
  const dir = new URL('../src/components/', import.meta.url);
  const marked = new Set(readdirSync(dir).flatMap(f => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/data-tour="([a-z-]+)"/g)].map(m => m[1])));
  for (const id of TOUR_IDS) {
    assert.ok(TOURS[id].steps.length >= 2, id);
    for (const s of TOURS[id].steps) {
      assert.ok(s.title && s.text, `${id}: ${s.title}`);
      if (s.target) assert.ok(marked.has(s.target), `${id}: nothing is marked data-tour="${s.target}"`);
    }
  }
  assert.deepEqual([isTourId('money'), isTourId('nope'), isTourId(null)], [true, false, false]);
});

// ─── End-to-end encryption ───────────────────────────────────────────────────
import {
  changePassphrase, createVault, isKeyBlob, newRecoveryKey, normalizeRecoveryKey, openRow, passphraseProblem,
  replaceRecoveryKey, sealRow, unlockWithPassphrase, unlockWithRecovery,
} from '../src/lib/crypto.ts';

const LOW = 1000;   // rounds: the real figure is 600k, too slow for a test run

test('recovery keys: 32 Crockford characters, read back leniently', () => {
  const k = newRecoveryKey();
  assert.match(k, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){7}$/);
  assert.notEqual(k, newRecoveryKey());
  assert.equal(normalizeRecoveryKey(k.toLowerCase().replace(/-/g, ' ')), k);
  assert.equal(normalizeRecoveryKey('o0il'.repeat(8)), '0011'.repeat(8).match(/.{4}/g)!.join('-'));
  assert.equal(normalizeRecoveryKey('short'), null);
  assert.equal(normalizeRecoveryKey('U'.repeat(32)), null);
});

test('passphrase rules', () => {
  assert.ok(passphraseProblem('short'));
  assert.ok(passphraseProblem('aaaaaaaaaaaa'));
  assert.equal(passphraseProblem('purple tiger runs'), null);
});

test('vault: passphrase and recovery key both open the same data key; wrong ones do not', async () => {
  const { key, blob, recoveryKey } = await createVault('correct horse battery', LOW);
  assert.ok(isKeyBlob(blob));
  assert.equal(key.extractable, false);
  assert.ok(!JSON.stringify(blob).includes('correct horse'));
  const row = { id: '11111111-1111-4111-8111-111111111111', updatedAt: '2026-01-01T00:00:00.000Z', deletedAt: null, body: 'secret diary' };
  const sealed = await sealRow(key, 'notes', row);
  assert.ok(!sealed.data.includes('secret'));

  const byPass = await unlockWithPassphrase(blob, 'correct horse battery');
  const byCode = await unlockWithRecovery(blob, recoveryKey.toLowerCase());
  assert.deepEqual(await openRow(byPass!, sealed), row);
  assert.deepEqual(await openRow(byCode!, sealed), row);
  assert.equal(await unlockWithPassphrase(blob, 'wrong horse battery'), null);
  assert.equal(await unlockWithRecovery(blob, newRecoveryKey()), null);
  assert.equal(isKeyBlob({ v: 2 }), false);
});

test('vault: changing the passphrase or recovery key keeps the data readable', async () => {
  const { key, blob, recoveryKey } = await createVault('first passphrase', LOW);
  const sealed = await sealRow(key, 'notes', { id: '22222222-2222-4222-8222-222222222222', updatedAt: 'x', deletedAt: null });
  assert.equal(await changePassphrase(blob, 'not it at all', 'second passphrase', LOW), null);
  const b2 = (await changePassphrase(blob, recoveryKey, 'second passphrase', LOW))!;
  assert.equal(await unlockWithPassphrase(b2, 'first passphrase'), null);
  assert.ok(await openRow((await unlockWithPassphrase(b2, 'second passphrase'))!, sealed));
  assert.ok(await unlockWithRecovery(b2, recoveryKey));

  assert.equal(await replaceRecoveryKey(b2, 'first passphrase'), null);
  const r = (await replaceRecoveryKey(b2, 'second passphrase'))!;
  assert.equal(await unlockWithRecovery(r.blob, recoveryKey), null);
  assert.ok(await openRow((await unlockWithRecovery(r.blob, r.recoveryKey))!, sealed));
});

test('sealed rows: compressed when large, bound to their table and id, tamper-evident', async () => {
  const { key } = await createVault('another passphrase', LOW);
  const other = (await createVault('another passphrase', LOW)).key;
  const id = '33333333-3333-4333-8333-333333333333';
  const big = { id, updatedAt: '2026-02-02T00:00:00.000Z', deletedAt: null, body: 'dal rice '.repeat(500) };
  const sealed = await sealRow(key, 'notes', big);
  assert.ok(sealed.data.length < 2000, 'repetitive text compresses');
  assert.deepEqual(await openRow(key, sealed), big);
  // The server's clock and tombstone win.
  const later = await openRow<typeof big>(key, { ...sealed, updatedAt: '2026-03-03T00:00:00.000Z', deletedAt: '2026-03-03T00:00:00.000Z' });
  assert.equal(later.updatedAt, '2026-03-03T00:00:00.000Z');
  assert.equal(later.deletedAt, '2026-03-03T00:00:00.000Z');

  await assert.rejects(openRow(other, sealed));
  await assert.rejects(openRow(key, { ...sealed, t: 'transactions' }));
  await assert.rejects(openRow(key, { ...sealed, id: '44444444-4444-4444-8444-444444444444' }));
  const bytes = Buffer.from(sealed.data, 'base64'); bytes[20] ^= 1;
  await assert.rejects(openRow(key, { ...sealed, data: bytes.toString('base64') }));
});

// ─── The 22:30 reminder text ─────────────────────────────────────────────────
import { openHabits, tonight } from '../src/lib/tonight.ts';

test('nightly reminder: says what is missing, or that all is done', () => {
  const day = '2026-12-22';   // a Tuesday
  const st = { createdAt: day, updatedAt: day, deletedAt: null };
  const h = (name: string, target: number, logs: [string, 'done' | 'rest'][] = [], weekdays = 0): HabitData => ({
    habit: { id: name, ...st, name, description: '', category: 'health', startDate: '2026-12-01', link: null },
    goals: [{ id: `${name}g`, ...st, habitId: name, weekStart: '2026-11-30', target, weekdays }],
    states: [], logs: new Map(logs), auto: new Set(),
  });
  const base = { today: day, tracksFood: true, foodDone: false, kcal: 0 };

  // Open habits: not done today, and the week not already won.
  const won = h('Read', 1, [['2026-12-21', 'done']]);
  const rested = h('Run', 5, [[day, 'rest']]);
  const notToday = h('Swim', 1, [], 0b0000001);   // Mondays only
  assert.deepEqual(openHabits([h('Walk', 5), won, rested, notToday, h('Gym', 3, [[day, 'done']])], day), ['Walk']);

  const both = tonight({ ...base, habits: [h('Walk', 5), h('Yoga', 7)] });
  assert.equal(both.today.title, 'Before you sleep');
  assert.match(both.today.body, /No meals logged today, and 2 habits are still open: Walk, Yoga\./);
  assert.match(tonight({ ...base, habits: [h('Walk', 5)] }).today.body, /Walk is still open/);
  assert.match(tonight({ ...base, foodDone: true, kcal: 1500, habits: [h('Walk', 5)] }).today.body, /^Walk is still open today\./);
  assert.match(tonight({ ...base, habits: [] }).today.body, /^No meals logged today\. Add what you ate/);
  const many = tonight({ ...base, foodDone: true, habits: ['A', 'B', 'C', 'D', 'E'].map(n => h(n, 7)) });
  assert.match(many.today.body, /5 habits still open today: A, B, C and 2 more\./);

  const done = tonight({ ...base, foodDone: true, kcal: 1850.4, habits: [h('Gym', 3, [[day, 'done']]), won] });
  assert.equal(done.today.title, 'All done today ✓');
  assert.equal(done.today.body, '1,850 kcal logged and every habit ticked. See you tomorrow.');
  assert.equal(tonight({ ...base, foodDone: true, habits: [] }).today.body, 'Food marked. See you tomorrow.');
  assert.equal(tonight({ ...base, tracksFood: false, habits: [won] }).today.body, 'Every habit ticked. See you tomorrow.');

  // A day the app wasn't opened, and someone tracking nothing at all.
  assert.match(both.empty.body, /Nothing logged today yet/);
  assert.match(tonight({ ...base, tracksFood: false, habits: [h('Walk', 5)] }).empty.body, /habits are waiting/);
  const idle = tonight({ ...base, tracksFood: false, habits: [] });
  assert.deepEqual([idle.today.title, idle.empty.title], ['Koku', 'Koku']);
  assert.equal(both.date, day);
});

test('shuffle gives a new paper and font each day, never the one of the day before', async () => {
  const store = new Map<string, string>();
  const root = { classList: { toggle() {} }, style: {} as Record<string, string>, dataset: {} as Record<string, string> };
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    document: { documentElement: root, querySelector: () => null },
    matchMedia: () => ({ matches: false }),
  });
  const RealDate = Date;
  let now = new RealDate(2026, 0, 1, 9).getTime();
  globalThis.Date = class extends RealDate { constructor() { super(now); } } as DateConstructor;
  try {
    const { paint, PAPERS, FONTS, KEYS } = await import('../src/lib/appearance.ts');
    const args = [PAPERS.map(p => ({ id: p.id, app: p.app, dark: p.dark })), FONTS.map(f => f.id), KEYS] as const;
    store.set(KEYS.paper, 'old');
    assert.equal(paint(...args).paper, 'old');
    store.set(KEYS.shuffle, '1');
    let before = { paper: 'old', font: 'default' };
    const seen = new Set<string>();
    for (let day = 0; day < 120; day++) {
      const a = paint(...args);
      assert.notEqual(a.paper, before.paper);
      assert.notEqual(a.font, before.font);
      now += 3 * 3600_000;                       // later the same day: the same look
      assert.deepEqual(paint(...args), a);
      assert.equal(root.dataset.paper, a.paper);
      assert.equal(a.dark, a.paper === 'midnight');
      seen.add(a.paper);
      before = a;
      now += 21 * 3600_000;
    }
    assert.equal(seen.size, PAPERS.length);    // every paper comes round
  } finally {
    globalThis.Date = RealDate;
  }
});

test('look: tampered or old saved values fall back safely, and the old light/dark choice still counts', async () => {
  const store = new Map<string, string>();
  const root = { classList: { on: false, toggle(_: string, v: boolean) { this.on = v; } }, style: {} as Record<string, string>, dataset: {} as Record<string, string> };
  let meta = '';
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    document: { documentElement: root, querySelector: () => ({ setAttribute: (_: string, v: string) => { meta = v; } }) },
    matchMedia: () => ({ matches: true }),   // device in dark mode
  });
  const { paint, PAPERS, FONTS, KEYS, PREPAINT } = await import('../src/lib/appearance.ts');
  const args = [PAPERS.map(p => ({ id: p.id, app: p.app, dark: p.dark })), FONTS.map(f => f.id), KEYS] as const;

  // Nothing saved: default paper follows the device.
  assert.deepEqual(paint(...args), { paper: 'default', font: 'default', dark: true });
  assert.equal(meta, '#000000');
  // The setting from before papers existed is honoured.
  store.set('notepad_theme', 'light');
  assert.equal(paint(...args).dark, false);
  // Anything that is not on the lists is ignored, never written into the page.
  store.set(KEYS.paper, '"><script>alert(1)</script>');
  store.set(KEYS.font, 'url(javascript:1)');
  assert.deepEqual(paint(...args), { paper: 'default', font: 'default', dark: false });
  assert.equal(root.dataset.paper, 'default');
  // A broken shuffle record starts a fresh day instead of throwing.
  store.set(KEYS.shuffle, '1');
  for (const bad of ['{', 'null', '[]', '{"day":"x","paper":"nope","font":"default"}']) {
    store.set(KEYS.today, bad);
    const a = paint(...args);
    assert.ok(PAPERS.some(p => p.id === a.paper) && FONTS.some(f => f.id === a.font), bad);
  }
  // Midnight is dark whatever the light/dark choice; light papers are light even on a dark device.
  store.delete(KEYS.shuffle); store.delete('notepad_theme');
  store.set(KEYS.paper, 'midnight'); assert.equal(paint(...args).dark, true);
  store.set(KEYS.paper, 'sage'); assert.equal(paint(...args).dark, false);
  assert.equal(meta, '#E4EADA');
  // The pre-paint script is plain, self-contained JS.
  assert.doesNotThrow(() => new Function(PREPAINT));
  assert.ok(!/\bimport\b|require\(/.test(PREPAINT));
});

// ─── 2.2.0 ──────────────────────────────────────────────────────────────────

const says = (line: string) => { const l = readLoan(line); return l ? `${l.kind}|${l.amount}|${l.person}` : '-'; };
test('everyday words for moving money are loans when a person is named', () => {
  for (const [line, want] of [
    ['Sent 500 to Rahul', 'lent|500|Rahul'], ['transferred 2k to rahul', 'lent|2000|Rahul'], ['Given 500 to Rahul', 'lent|500|Rahul'], ['lended 500 to rahul', 'lent|500|Rahul'],
    ['Rahul took 500', 'lent|500|Rahul'], ['Rahul has to give me 500', 'lent|500|Rahul'], ['Pending from Rahul 500', 'lent|500|Rahul'],
    ['Rahul gave me 500', 'borrowed|500|Rahul'], ['Rahul sent me 500', 'borrowed|500|Rahul'], ['Need to give 500 to Rahul', 'borrowed|500|Rahul'], ['borowed 500 from rahul', 'borrowed|500|Rahul'],
    ['Received 500 from Rahul', 'got_back|500|Rahul'], ['Rahul paid me 500', 'got_back|500|Rahul'], ['Got 500 from rahul', 'got_back|500|Rahul'], ['Rahul paid 500', 'got_back|500|Rahul'],
    ['Paid 500 to Rahul', 'paid_back|500|Rahul'], ['Paid Rahul 500', 'paid_back|500|Rahul'],
  ]) assert.equal(says(line), want, line);
});
test('spending and income are not loans', () => {
  for (const line of ['Paid 500 for lunch', 'Paid electricity bill 900', 'Paid 900 to electricity board', 'Received salary 50000', 'Received 50000 from salary', 'Got 500 cashback',
    'Paid 12000 rent to Mr Shah', 'Sent parcel 500', 'Took medicine 500', 'I took 500 mg', 'Given 500 thanks', 'Transfer 500'])
    assert.equal(says(line), '-', line);
  assert.deepEqual(readLoans('Paid:\nMilk 400\nRahul 500'), []);        // a heading of spending makes no loans
});
test('the number of a list is never the amount', () => {
  for (const [line, want] of [
    ['3. Borrowed 50 from Ayush', 'borrowed|50|Ayush'], ['2) gave 80 to Ayush', 'lent|80|Ayush'], ['(4) Lent 1200 to rahul', 'lent|1200|Rahul'], ['5. Lent 1200 to rahul', 'lent|1200|Rahul'],
    ['12.Lent 20 to Rahul', 'lent|20|Rahul'], ['- [ ] Lent 75 to Rahul', 'lent|75|Rahul'], ['#7 Lent 300 to Rahul', 'lent|300|Rahul'], ['1. I lent Rahul 2503 rupees.', 'lent|2503|Rahul'],
    ['Lent Rahul: 500', 'lent|500|Rahul'], ['Lent Rahul:500', 'lent|500|Rahul'], ['Lent Rahul - 500', 'lent|500|Rahul'], ['Lent Rahul -500', 'lent|500|Rahul'],
    ['Lent 1.5k to Rahul', 'lent|1500|Rahul'], ['Lent 1,00,000 to Rahul', 'lent|100000|Rahul'], ['lent 99.99 to Rahul', 'lent|99.99|Rahul'],
  ]) assert.equal(says(line), want, line);
});
const made = (n: number, amount: number, person: string, date: string, type: Transaction['type'] = 'lent'): Transaction =>
  ({ ...loan(type, amount, person), id: `m${n}`, date, createdAt: `${date}T10:0${n}:00.000Z`, fromNoteId: 'note' });
test('a note totals each person exactly as Money does', () => {
  const mine = [made(1, 2503, 'Rahul', '2026-12-17'), made(2, 50000, 'Mayur patel', '2026-12-17'), made(3, 19000, 'Ayush', '2026-12-17'), made(4, 600, 'rahul', '2026-12-20'), made(5, 1200, 'Rahul', '2026-12-25')];
  assert.deepEqual(notePeople(mine, mine).map(p => [p.person, p.amount, p.count, p.last]),
    [['Mayur patel', 50000, 1, '2026-12-17'], ['Ayush', 19000, 1, '2026-12-17'], ['Rahul', 4303, 3, '2026-12-25']]);
  const settled = { ...loan('got_back', 4303, 'Rahul'), date: '2026-12-26' };
  const after = notePeople(mine, [...mine, settled]);
  assert.equal(after.find(p => p.person === 'Rahul')!.amount, 0);
  for (const b of balances([...mine, settled])) assert.equal(after.find(p => p.person === b.person)!.amount, b.amount);
});
test('each line gets the day it was put in Money; two alike take theirs in order', () => {
  const note = { title: 'Money lent', content: '1. Lent 500 to Rahul\n\nmilk\n2. Lent 500 to Rahul\n3. Lent 70 to Amit' };
  const linked = [made(2, 500, 'Rahul', '2026-12-25'), made(1, 500, 'Rahul', '2026-12-17')];
  assert.deepEqual([...lineDates(note, linked)], [[0, '2026-12-17'], [3, '2026-12-25']]);
  assert.deepEqual([...lineDates({ title: 'Lent 70 to Amit', content: 'x' }, [made(3, 70, 'Amit', '2026-12-17')])], []);   // the title has no line below
});

test('every built-in dish has its fibre and saturated fat, within its carbs and fat', () => {
  for (const { name, per100: p } of COMMON_FOODS) {
    assert.ok(p.fibre != null && p.sat != null, name);
    assert.ok(p.sat! <= p.fat && p.fibre! <= p.carbs, name);
  }
});
test('a day splits its fat; what isn’t known is said, not counted as nothing', () => {
  const day = sumDay([{ calories: 300, protein: 1, carbs: 10, fat: 20, fibre: 4, sat: 8 }, { calories: 90, protein: 0, carbs: 0, fat: 10 }] as FoodEntry[]);
  assert.deepEqual([day.fat, day.sat, day.unsat, day.unsplit, day.fibre], [30, 8, 12, 10, 4]);
  assert.deepEqual(finerTargets({ cal: 2000, protein: 100, carbs: 250, fat: 60 }), { fibre: 28, sat: 22, unsat: 38 });
});
test('dishes from before are filled in, and their own figures always win', () => {
  forgetDetails();
  const old = eaten('100 g Paneer', 'Paneer', 100, { cal: 296, protein: 19, carbs: 4, fat: 23 });
  const full = completedEntry(old);
  assert.deepEqual([full.sat, full.fibre], [14.5, 0]);
  assert.equal(old.sat, undefined);                                        // the row itself is untouched
  assert.equal(completedEntry({ ...old, sat: 3, fibre: 1 }).sat, 3);
  const mine = eaten('200 g Zorb', 'Zorb', 200, { cal: 100, protein: 1, carbs: 10, fat: 5 });
  assert.equal(completedEntry(mine).sat, null);
  assert.deepEqual(missingDetails([old, mine, mine]), ['Zorb']);
  keepDetail('Zorb', { fibre: 3, share: 0.4 });
  assert.deepEqual([completedEntry(mine).sat, completedEntry(mine).fibre], [4, 6]);
  assert.deepEqual(missingDetails([mine]), []);
  assert.equal(completed('Black water', { cal: 5, protein: 0, carbs: 1, fat: 0 }).sat, 0);   // no fat: no saturated fat
  keepDetail('Zorb', { fibre: null, share: null });                        // looked up, nothing found: not asked again today
  assert.deepEqual(missingDetails([mine]), []);
  assert.deepEqual(missingDetails([mine], Date.now() + 31 * 86_400_000), ['Zorb']);
  forgetDetails();
});
test('one mistyped product can’t decide a dish’s fat', () => {
  const f = (name: string, fat: number, sat: number | null) => ({ name, per100: { cal: 100, protein: 0, carbs: 5, fat, sat, fibre: 2 }, from: 'database' as const });
  const { share } = detailFrom('zorb', [f('Zorb', 10, 10), f('Zorb a', 10, 4), f('Zorb b', 10, 4.2), f('Other', 10, 9), f('Zorb c', 10, null)]);
  assert.ok(Math.abs(share! - 0.42) < 1e-9);
});
test('figures of the public databases are read, and impossible ones dropped', () => {
  const [u] = fromUsda([{ description: 'AVOCADOS, RAW', foodNutrients: [{ nutrientId: 1008, value: 160 }, { nutrientId: 1004, value: 14.7 }, { nutrientId: 1258, value: 2.13 }, { nutrientId: 1079, value: 6.7 }] }]);
  assert.deepEqual([u.name, u.per100.fat, u.per100.sat, u.per100.fibre], ['Avocados, Raw', 14.7, 2.13, 6.7]);
  const off = fromOff([
    { product_name: 'Paneer', brands: 'Amul,Other', nutriments: { 'energy-kcal_100g': '300', fat_100g: 25, 'saturated-fat_100g': 15 } },
    { product_name: 'Broken', nutriments: { 'energy-kcal_100g': 4000, fat_100g: 25 } },
    { product_name: 'Fatter than fat', nutriments: { 'energy-kcal_100g': 100, fat_100g: 5, 'saturated-fat_100g': 50 } },
    { product_name: 'Empty' }, {},
  ]);
  assert.deepEqual(off.map(f => [f.name, f.per100.sat, f.per100.fibre]), [['Paneer (Amul)', 15, undefined]]);
});
test('the web is asked without cookies or address, one database may fail, both failing is an error', async () => {
  const real = globalThis.fetch;
  const asked: RequestInit[] = [];
  const answer = (usda: number, off: number) => { globalThis.fetch = (async (url: string, init: RequestInit) => {
    asked.push(init);
    const status = url.includes('usda') ? usda : off;
    return new Response(JSON.stringify(url.includes('usda') ? { foods: [] } : { hits: [{ product_name: 'Zorb', nutriments: { 'energy-kcal_100g': 90 } }, { product_name: 'Unrelated', nutriments: { 'energy-kcal_100g': 90 } }] }), { status });
  }) as typeof fetch; };
  try {
    answer(500, 200);
    assert.deepEqual((await searchWeb('zorb')).map(f => f.name), ['Zorb']);
    for (const i of asked) assert.deepEqual([i.credentials, i.referrerPolicy], ['omit', 'no-referrer']);
    answer(500, 500);
    await assert.rejects(searchWeb('zorb'));
    answer(429, 200);
    await searchWeb('zorb');
    const before = asked.length;
    await searchWeb('zorb');
    assert.equal(asked.length, before + 1);                                // "too many": that one is left alone for a while
  } finally { globalThis.fetch = real; }
});
test('reading a long note stays quick', () => {
  const text = Array.from({ length: 3000 }, (_, i) => `${i % 900}. ${['Lent', 'Paid', 'milk', 'Sent'][i % 4]} ${i + 100} to Person${i} and some more words here`).join('\n');
  const t0 = performance.now();
  readLoans(text);
  assert.ok(performance.now() - t0 < 1500, `${Math.round(performance.now() - t0)} ms`);
  const hostile = `lent ${'a '.repeat(190)}1`;                              // as long as a line is ever read
  const t1 = performance.now();
  readLoans(hostile);
  assert.ok(performance.now() - t1 < 200);
});
