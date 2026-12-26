import { COMMON_FOODS } from './commonFoods.ts';
import { scale } from './nutrition.ts';
import type { FoodEntry, Macros } from './types.ts';

// Turning a written line ("3 boiled eggs", "150g chicken") into food + grams.

// ─── Reading the amount ─────────────────────────────────────────────────────

export interface ParsedLine { qty: number; unit: string | null; name: string }

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25,
};
const UNITS: Record<string, string> = {
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', grm: 'g',
  kg: 'kg', kgs: 'kg', oz: 'oz', lb: 'lb', lbs: 'lb',
  ml: 'ml', l: 'l', ltr: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l',
  cup: 'cup', cups: 'cup', bowl: 'bowl', bowls: 'bowl', katori: 'katori', katoris: 'katori',
  glass: 'glass', glasses: 'glass', plate: 'plate', plates: 'plate',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  spoon: 'tbsp', spoons: 'tbsp', scoop: 'scoop', scoops: 'scoop', handful: 'handful', handfuls: 'handful',
  slice: 'piece', slices: 'piece', piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece', nos: 'piece',
};
const WEIGHED: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, ml: 1, l: 1000 };
// Household measures for foods that don't carry their own weight.
const MEASURES: Record<string, number> = {
  cup: 200, bowl: 250, katori: 150, glass: 250, plate: 300, tbsp: 15, tsp: 5, scoop: 32, handful: 30, piece: 100,
};
// Share of a food's own cup weight that other vessels hold.
const PER_CUP: Record<string, number> = { cup: 1, bowl: 1.25, katori: 0.75, glass: 1.04 };

const NUM = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)`;
const UNIT = `(${Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|')})`;
const LEADING = new RegExp(`^${NUM}(?![\\d.%])\\s*(?:x\\s+)?(?:${UNIT}\\b\\.?)?\\s*(?:of\\s+)?(.+)$`, 'i');
const LEADING_WORD = new RegExp(`^(${Object.keys(WORDS).join('|')})\\s+(?:a\\s+)?(?:${UNIT}\\b\\s*)?(?:of\\s+)?(.+)$`, 'i');
const TRAILING = new RegExp(`^(.+?)[\\s,:(-]+(?:x\\s*)?${NUM}\\s*(?:${UNIT}\\b)?\\.?\\)?$`, 'i');
const BARE_UNIT = new RegExp(`^${UNIT}\\s+(?:of\\s+)?(.+)$`, 'i');

function toNumber(s: string): number {
  return s.trim().split(/\s+/).reduce((sum, part) => {
    const [a, b] = part.split('/');
    return sum + (b ? Number(a) / Number(b) : Number(a));
  }, 0);
}

export function parseLine(text: string): ParsedLine {
  const s = text.trim().replace(/\s+/g, ' ');
  const unit = (u?: string) => (u ? UNITS[u.toLowerCase()] : null);
  const ok = (qty: number) => Number.isFinite(qty) && qty > 0 && qty <= 99_999;

  let m = s.match(LEADING);
  if (m && ok(toNumber(m[1]))) return { qty: toNumber(m[1]), unit: unit(m[2]), name: m[3].trim() };
  m = s.match(LEADING_WORD);
  if (m) return { qty: WORDS[m[1].toLowerCase()], unit: unit(m[2]), name: m[3].trim() };
  m = s.match(TRAILING);
  if (m && ok(toNumber(m[2]))) return { qty: toNumber(m[2]), unit: unit(m[3]), name: m[1].trim() };
  m = s.match(BARE_UNIT);
  if (m) return { qty: 1, unit: unit(m[1]), name: m[2].trim() };
  return { qty: 1, unit: null, name: s };
}

// ─── Foods ──────────────────────────────────────────────────────────────────

export interface Amount { qty: number; unit: string }

export interface Food {
  name: string;
  per100: Macros;
  piece?: number;
  cup?: number;
  /** Grams per unit this user settled on earlier ("piece" → 120). */
  learned?: Record<string, number>;
  /** The amount this user had last time. */
  last?: Amount;
  from: 'yours' | 'common' | 'database';
  /** The other name it was found by: "chawal" for White rice. */
  alias?: string;
}

const countUnit = (p: ParsedLine) => p.unit ?? 'piece';

export function gramsFor(p: ParsedLine, food: Pick<Food, 'piece' | 'cup' | 'learned'>): number {
  const unit = countUnit(p);
  const each =
    WEIGHED[unit]
    ?? food.learned?.[unit]
    ?? (unit === 'piece' || unit === 'scoop' ? food.piece : undefined)
    ?? (food.cup && PER_CUP[unit] ? food.cup * PER_CUP[unit] : undefined)
    ?? MEASURES[unit];
  return Math.min(99_999, Math.round(p.qty * each * 10) / 10);
}

/** Offered besides grams and ounces. */
export const MEASURE_CHOICES = ['piece', 'ml', 'cup', 'bowl', 'katori', 'glass', 'plate', 'tbsp', 'tsp', 'scoop'];
export const isWeight = (unit: string) => unit in WEIGHED;

/** Was an amount written, or only a name? */
export const hasAmount = (text: string) => parseLine(text).name !== text.trim().replace(/\s+/g, ' ');

const round = (n: number) => Math.round(n * 100) / 100;

/** A weight in another unit: 200 g as 7.05 oz. */
export const inUnit = (grams: number, unit: string) => round(grams / WEIGHED[unit]);

/** Grams or ounces: whichever this user weighed with last. `own` is newest first. */
export function weighsIn(own: OwnFoods): 'g' | 'oz' {
  for (const f of own.values()) if (f.last?.unit === 'g' || f.last?.unit === 'oz') return f.last.unit;
  return 'g';
}

/** What to start from: the amount typed, else the last one of this dish, else the weight of one piece or 100 g. */
export function startAmount(text: string, food: Food | null, unit: 'g' | 'oz' = 'g'): Amount {
  const p = parseLine(text);
  if (hasAmount(text)) return { qty: p.qty, unit: countUnit(p) };
  return food?.last ?? { qty: inUnit(food?.piece && !food.cup ? food.piece : 100, unit), unit };
}

export const amountText = ({ qty, unit }: Amount) =>
  isWeight(unit) ? `${round(qty)} ${unit}` : `${round(qty)} ${unit}${qty > 1 && !unit.startsWith('t') ? 's' : ''}`;

/** The line as it is kept: "200 g Rice", "3 Boiled egg". Reads back to the same amount and name. */
export function lineText({ qty, unit }: Amount, name: string): string {
  const short = `${round(qty)} ${name}`;
  const text = unit === 'piece' && parseLine(short).name === name && !parseLine(short).unit ? short : `${round(qty)} ${unit} ${name}`;
  return text.slice(0, 200);
}

/** True when the line states a weight, so the grams are the user's and not an estimate. */
export const isWeighed = (text: string) => (parseLine(text).unit ?? '') in WEIGHED;

/** The entry fields for a line once its food is known. */
export function resolved(text: string, food: Food) {
  const grams = gramsFor(parseLine(text), food);
  return { foodName: food.name, grams, per100: food.per100, ...scale(food.per100, grams), status: 'ok' as const };
}

// ─── Matching names ─────────────────────────────────────────────────────────

export const singular = (w: string) =>
  w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y`
  : w.length > 4 && /(oes|ches|shes|sses)$/.test(w) ? w.slice(0, -2)
  : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1)
  : w;

const FILLER = new Set(['and', 'with', 'of', 'the', 'in', 'some', 'my', 'fresh', 'plain', 'cooked', 'homemade', 'home', 'made', 'hot', 'small', 'medium', 'large', 'big']);

export const words = (s: string): string[] =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(singular);

/** Order, plurals and filler words don't change what food it is. */
export const foodKey = (name: string): string => {
  const all = words(name);
  const kept = all.filter(w => !FILLER.has(w));
  return [...new Set(kept.length ? kept : all)].sort().join(' ');
};

const COMMON_BY_KEY = new Map<string, Food>();
for (const { aliases, ...f } of COMMON_FOODS) {
  for (const a of aliases) {
    const k = foodKey(a);
    if (!COMMON_BY_KEY.has(k)) COMMON_BY_KEY.set(k, { ...f, from: 'common' });
  }
}

export type OwnFoods = Map<string, Food>;

// The search and the sheet it opens ask for the same list.
const ownOf = new WeakMap<FoodEntry[], OwnFoods>();

/** Foods this user has logged before, newest first, keyed by how they wrote them. */
export function ownFoods(entries: FoodEntry[]): OwnFoods {
  const kept = ownOf.get(entries);
  if (kept) return kept;
  const out: OwnFoods = new Map();
  ownOf.set(entries, out);
  const newest = entries
    .filter(e => e.status === 'ok' && e.per100)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  for (const e of newest) {
    const p = parseLine(e.text);
    const key = foodKey(p.name);
    const unit = countUnit(p);
    let food = out.get(key);
    if (!food) {
      food = { name: e.foodName ?? p.name, per100: e.per100!, learned: {}, last: { qty: p.qty, unit }, from: 'yours' };
      out.set(key, food);
    }
    if (!(unit in WEIGHED) && e.grams && !(unit in food.learned!)) food.learned![unit] = e.grams / p.qty;
  }
  return out;
}

/** A match certain enough to use without asking. Own foods win over the common list. */
export function exactFood(name: string, own: OwnFoods): Food | null {
  const key = foodKey(name);
  if (!key) return null;
  const common = COMMON_BY_KEY.get(key);
  const mine = own.get(key);
  return mine ? { ...common, ...mine } : common ?? null;
}

/** Every typed word starts a word of `candidate`. */
export const covers = (typed: string[], candidate: string) => {
  const have = words(candidate);
  return typed.length > 0 && typed.every(t => have.some(h => h.startsWith(t)));
};

/** Instant suggestions while typing, best first. */
export function localSuggestions(name: string, own: OwnFoods, limit = 5): Food[] {
  const typed = words(name);
  if (typed.length === 0) return [];
  const out = new Map<string, Food>();
  const add = (f: Food) => { const k = foodKey(f.name); if (!out.has(k)) out.set(k, f); };

  const exact = exactFood(name, own);
  if (exact) add(exact);
  for (const [key, f] of own) if (covers(typed, key) || covers(typed, f.name)) add(f);
  COMMON_FOODS
    .map(({ aliases, ...f }) => {
      const hit = aliases.find(a => covers(typed, a));
      // Names that open with what was typed, then the shorter ones.
      const named = covers(typed, f.name);
      // Found by its own name first, then by another one.
      return hit ? { f: named ? f : { ...f, alias: hit }, rank: (named ? 0 : 1000) + (words(hit)[0].startsWith(typed[0]) ? 0 : 100) + hit.length } : null;
    })
    .filter(x => x !== null)
    .sort((a, b) => a.rank - b.rank)
    .forEach(x => add({ ...x.f, from: 'common' }));
  return [...out.values()].slice(0, limit);
}

/** Can the best database hit be used without asking? Only if it has every word. */
export const isConfident = (name: string, food: Food) =>
  covers(words(name).filter(w => !FILLER.has(w)), food.name);

/** "150g chick" + "Chicken breast" → "150g Chicken breast": the amount stays as typed. */
export function withName(text: string, name: string): string {
  const typed = parseLine(text).name;
  const at = text.toLowerCase().lastIndexOf(typed.toLowerCase());
  return (at < 0 ? name : text.slice(0, at) + name + text.slice(at + typed.length)).slice(0, 200);
}

// ─── The same dish twice ────────────────────────────────────────────────────

const dishName = (e: Pick<FoodEntry, 'foodName' | 'text'>) => words(e.foodName ?? parseLine(e.text).name).join(' ');

/** Only the very same name is the same dish: rice and fried rice, or raw and cooked, are not. */
export const sameDish = (foods: FoodEntry[], name: string): FoodEntry | undefined =>
  foods.find(e => e.status === 'ok' && !!e.grams && dishName(e) === words(name).join(' '));

type Portion = Pick<FoodEntry, 'text' | 'grams' | 'per100' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'sat'>;

/** Two helpings as one line. The totals are added, so they stay exact even if the numbers differed. */
export function mergePortions(a: Portion, b: Portion, name: string): Portion {
  const pa = parseLine(a.text), pb = parseLine(b.text);
  const ua = countUnit(pa), ub = countUnit(pb);
  const add = (x: number | null, y: number | null) => round((x ?? 0) + (y ?? 0));
  const grams = add(a.grams, b.grams);
  const total = { calories: add(a.calories, b.calories), protein: add(a.protein, b.protein), carbs: add(a.carbs, b.carbs), fat: add(a.fat, b.fat) };
  // Known only when it is known of both.
  const both = (x?: number | null, y?: number | null) => (x == null || y == null ? null : round(x + y));
  const finer = { fibre: both(a.fibre, b.fibre), sat: both(a.sat, b.sat) };
  const each = (n: number) => Math.round((n / grams) * 100 * 1000) / 1000;
  const same = a.per100 && b.per100 && (['cal', 'protein', 'carbs', 'fat', 'fibre', 'sat'] as const).every(k => (a.per100![k] ?? null) === (b.per100![k] ?? null));
  return {
    ...total, ...finer, grams,
    text: lineText(ua === ub ? { qty: pa.qty + pb.qty, unit: ua } : { qty: grams, unit: 'g' }, name),
    per100: same ? a.per100 : { cal: each(total.calories), protein: each(total.protein), carbs: each(total.carbs), fat: each(total.fat), fibre: finer.fibre === null ? null : each(finer.fibre), sat: finer.sat === null ? null : each(finer.sat) },
  };
}

/** Dishes eaten most recently, for one-tap adding. */
export const recentDishes = (own: OwnFoods, limit = 8): Food[] => {
  const seen = new Set<string>();
  return [...own.values()].filter(f => { const k = words(f.name).join(' '); return !seen.has(k) && !!seen.add(k); }).slice(0, limit);
};

/** `name` in plain and matched runs: the start of each word that opens with a typed one. */
export function highlight(name: string, typed: string): { text: string; hit: boolean }[] {
  const q = (typed.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const out: { text: string; hit: boolean }[] = [];
  const push = (text: string, hit: boolean) => { if (text) out.push({ text, hit }); };
  for (const part of name.split(/([\p{L}\p{N}]+)/u)) {
    const n = q.reduce((best, t) => (part.toLowerCase().startsWith(t) && t.length > best ? t.length : best), 0);
    push(part.slice(0, n), true);
    push(part.slice(n), false);
  }
  return out;
}
