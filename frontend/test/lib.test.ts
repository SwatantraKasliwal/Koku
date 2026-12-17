import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, exactFood, resolved, ownFoods, isConfident, localSuggestions, foodKey, highlight, lineText, mergePortions, sameDish, startAmount, weighsIn } from '../src/lib/foodLine.ts';
import { COMMON_FOODS } from '../src/lib/commonFoods.ts';
import { computePlan, bodyError, sumDay } from '../src/lib/nutrition.ts';
import { summarize, cardBalances, parseAmount, rupees, looksLikeCardBill } from '../src/lib/money.ts';
import { runOf, toAsk, trackedDays } from '../src/lib/consistency.ts';
import { monthFigures, niceMax, type DayFigures } from '../src/lib/analysis.ts';
import { addMonths, daysOfMonth, firstOpenDay, openDay, addDays, today } from '../src/lib/dates.ts';
import { adherence, isDue, onDay, stopBefore } from '../src/lib/supplements.ts';
import { cardCycle, cycleOf } from '../src/lib/cards.ts';
import type { FoodEntry, MoneySource, Supplement, SupplementLog, Transaction, BodyDetails } from '../src/lib/types.ts';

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
  assert.deepEqual(sumDay([e, { ...e, calories: 100.4 }]), { cal: 100, protein: 0, carbs: 0, fat: 0 });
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
  assert.deepEqual(sumDay([{ calories: 100, protein: 1, carbs: 1, fat: 1 } as FoodEntry], [whey, tick('2026-12-10')]), { cal: 228, protein: 26, carbs: 3, fat: 2 });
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
