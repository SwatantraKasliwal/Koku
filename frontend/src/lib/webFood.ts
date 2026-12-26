import { covers, words, type Food } from './foodLine.ts';
import type { Macros } from './types.ts';

// Food figures straight from the public databases, asked by the browser itself: USDA FoodData
// Central for plain ingredients, Open Food Facts for packaged ones. Works while Koku's own
// server sleeps; the server is asked only when these know nothing. Both allow any website
// (CORS); the addresses are also listed in the page's policy (src/proxy.ts). Only the words
// searched are sent: no cookie, no account, no page address.

/** USDA's public key: a few lookups an hour per person. A free key of your own allows 1000. It is visible to anyone using the app. */
const USDA_KEY = process.env.NEXT_PUBLIC_FDC_KEY || 'DEMO_KEY';
const USDA = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const OFF = 'https://search.openfoodfacts.org/search';
const WAIT = 6_000;

const figure = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
};

/** Open databases hold typing mistakes: 100 g can't weigh more than 100 g, nor hold more than pure fat does. */
export function plausible(p: Macros): boolean {
  return p.cal > 0 && p.cal <= 905 && p.protein + p.carbs + p.fat <= 105 && (p.sat ?? 0) <= p.fat + 0.5 && (p.fibre ?? 0) <= 100;
}

const food = (name: string, per100: Macros): Food => ({ name: name.slice(0, 120), per100, from: 'database' });

interface UsdaFood { description?: string; foodNutrients?: { nutrientId?: number; value?: number }[] }
export function fromUsda(list: UsdaFood[]): Food[] {
  return list.flatMap(f => {
    const of = (id: number) => figure(f.foodNutrients?.find(n => n.nutrientId === id)?.value);
    const name = f.description?.trim().toLowerCase().replace(/(^|[\s(-])\p{Ll}/gu, c => c.toUpperCase());
    const cal = of(1008);
    if (!name || !cal) return [];
    const per100: Macros = { cal, protein: of(1003) ?? 0, carbs: of(1005) ?? 0, fat: of(1004) ?? 0, fibre: of(1079), sat: of(1258) };
    return plausible(per100) ? [food(name, per100)] : [];
  });
}

interface OffProduct { product_name?: string; brands?: string | string[]; nutriments?: Record<string, unknown> }
export function fromOff(list: OffProduct[]): Food[] {
  return list.flatMap(p => {
    const n = p.nutriments ?? {};
    const name = p.product_name?.trim();
    const cal = figure(n['energy-kcal_100g']);
    if (!name || !cal) return [];
    const per100: Macros = {
      cal, protein: figure(n.proteins_100g) ?? 0, carbs: figure(n.carbohydrates_100g) ?? 0, fat: figure(n.fat_100g) ?? 0,
      fibre: figure(n.fiber_100g), sat: figure(n['saturated-fat_100g']),
    };
    const brand = (Array.isArray(p.brands) ? p.brands : (p.brands ?? '').split(','))[0]?.trim();
    return plausible(per100) ? [food(brand ? `${name} (${brand})` : name, per100)] : [];
  });
}

/** Until when a database that said "too many" is left alone. */
const resting = new Map<string, number>();

async function ask<T>(url: string, body: object | undefined, signal?: AbortSignal): Promise<T> {
  const host = new URL(url).host;
  if ((resting.get(host) ?? 0) > Date.now()) throw new Error('resting');
  const res = await fetch(url, {
    signal: AbortSignal.any([AbortSignal.timeout(WAIT), ...(signal ? [signal] : [])]),
    credentials: 'omit', referrerPolicy: 'no-referrer',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (res.status === 429) resting.set(host, Date.now() + 10 * 60_000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/** Words of the name that weren't asked for: the fewer, the closer. A brand doesn't count. */
const extra = (typed: string[], name: string) => words(name.replace(/\([^)]*\)$/, '')).length - typed.length;

/** Dishes with every word of `query`, plain ones first. Throws when neither database answered. */
export async function searchWeb(query: string, signal?: AbortSignal): Promise<Food[]> {
  const typed = words(query);
  if (!typed.length) return [];
  const [usda, off] = await Promise.allSettled([
    ask<{ foods?: UsdaFood[] }>(`${USDA}?api_key=${encodeURIComponent(USDA_KEY)}`,
      { query, pageSize: 20, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'], requireAllWords: true }, signal).then(r => fromUsda(r.foods ?? [])),
    ask<{ hits?: OffProduct[] }>(`${OFF}?q=${encodeURIComponent(query)}&page_size=20&fields=product_name,brands,nutriments`, undefined, signal).then(r => fromOff(r.hits ?? [])),
  ]);
  if (usda.status === 'rejected' && off.status === 'rejected') throw new Error('No food database could be reached');
  const near = (r: PromiseSettledResult<Food[]>) => (r.status === 'fulfilled' ? r.value : [])
    .filter(f => covers(typed, f.name)).sort((a, b) => extra(typed, a.name) - extra(typed, b.name));
  const out = new Map<string, Food>();
  for (const f of [...near(usda), ...near(off)]) { const k = f.name.toLowerCase(); if (!out.has(k)) out.set(k, f); }
  return [...out.values()];
}
