import { useEffect, useSyncExternalStore } from 'react';
import { exactFood, foodKey, isConfident, parseLine, type Food } from './foodLine.ts';
import type { FoodEntry, Macros } from './types.ts';

// Fibre and the kinds of fat, for dishes written down without them: everything logged before
// 2.2.0, and foods whose source doesn't say. Filled in when shown, never written to the
// notebook: rewriting old rows would sync them all again and make every old day look edited.
//   1. the built-in list (commonFoods.ts)   2. what this device looked up before   3. the web

/** fibre: grams per 100 g. share: how much of the fat is saturated, 0 to 1. */
export interface Detail { fibre: number | null; share: number | null }

const KEY = 'notepad_food_details';
const RETRY_AFTER = 30 * 86_400_000;
type Kept = Detail & { at: number };

let cache: Map<string, Kept> | null = null;
let version = 0;
const listeners = new Set<() => void>();
function kept(): Map<string, Kept> {
  if (!cache) {
    try { cache = new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Kept>)); } catch { cache = new Map(); }
  }
  return cache;
}
export function keepDetail(name: string, d: Detail) {
  kept().set(foodKey(name), { ...d, at: Date.now() });
  // The newest 500 dishes: more than anyone eats, and small enough to store.
  while (kept().size > 500) kept().delete(kept().keys().next().value!);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept()))); } catch { /* full or private: kept until the app closes */ }
  version++;
  listeners.forEach(fn => fn());
}
export function forgetDetails() { cache = new Map(); version++; try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }

const NONE = new Map<string, Food>();
const shareOf = (p: Macros) => (p.sat == null ? null : p.fat > 0 ? Math.min(1, p.sat / p.fat) : 0);

export function detailOf(name: string): Detail {
  const common = exactFood(name, NONE)?.per100;
  if (common) return { fibre: common.fibre ?? null, share: shareOf(common) };
  return kept().get(foodKey(name)) ?? { fibre: null, share: null };
}

const round = (n: number) => Math.round(n * 100) / 100;
export const lacks = (p: { fat?: number | null; fibre?: number | null; sat?: number | null }) => p.fibre == null || (p.sat == null && !!p.fat);

/** Figures per 100 g with what is known about the dish filled in. */
export function completed(name: string, p: Macros): Macros {
  if (p.fibre != null && p.sat != null) return p;
  const d = detailOf(name);
  return {
    ...p,
    fibre: p.fibre ?? (d.fibre === null ? null : Math.min(d.fibre, p.carbs)),
    sat: p.sat ?? (p.fat === 0 ? 0 : d.share === null ? null : round(p.fat * d.share)),
  };
}

export const nameOf = (e: Pick<FoodEntry, 'foodName' | 'text'>) => e.foodName ?? parseLine(e.text).name;

/** The same for a written line: its own figures always win. */
export function completedEntry(e: FoodEntry): FoodEntry {
  if (e.status !== 'ok' || (e.fibre != null && e.sat != null)) return e;
  const d = detailOf(nameOf(e));
  const fat = e.fat ?? 0;
  const fibre = e.fibre ?? (d.fibre === null || !e.grams ? null : round(Math.min((d.fibre * e.grams) / 100, e.carbs ?? 0)));
  const sat = e.sat ?? (fat === 0 ? 0 : d.share === null ? null : round(fat * d.share));
  return { ...e, fibre, sat, per100: e.per100 && completed(nameOf(e), e.per100) };
}

// ─── Looking them up ────────────────────────────────────────────────────────

const median = (list: number[]) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] : null);

/** From the closest dishes found: the middle one of up to five, so one mistyped product can't decide. */
export function detailFrom(name: string, found: Food[]): Detail {
  const same = found.filter(f => isConfident(name, f));
  return {
    fibre: median(same.map(f => f.per100.fibre).filter(n => n != null).slice(0, 5)),
    share: median(same.filter(f => f.per100.fat > 0.3).map(f => shareOf(f.per100)).filter(n => n !== null).slice(0, 5)),
  };
}

/** Dishes to look up: newest first, each once, and not again for a month when nothing was found. */
export function missingDetails(entries: FoodEntry[], now = Date.now()): string[] {
  const out = new Map<string, string>();
  const newest = [...entries].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  for (const e of newest) {
    if (e.status !== 'ok' || !lacks(completedEntry(e))) continue;
    const name = nameOf(e), key = foodKey(name);
    if (!key || out.has(key) || (kept().get(key)?.at ?? 0) > now - RETRY_AFTER) continue;
    out.set(key, name);
  }
  return [...out.values()];
}

/** Redraws when a detail arrives. */
export const useDetails = () => useSyncExternalStore(
  fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => version, () => 0);

/** Fills in what is missing, one dish at a time and unhurried: the databases are free and shared. */
export function useDetailLookups(entries: FoodEntry[], find: (name: string) => Promise<Food[]>) {
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let done = 0;
    const next = async () => {
      if (stopped) return;
      const name = navigator.onLine && !document.hidden ? missingDetails(entries)[0] : undefined;
      if (name) {
        try {
          keepDetail(name, detailFrom(name, await find(name)));
          done++;
        } catch { done = 99; /* nothing could be reached: wait longer, keep it on the list */ }
      }
      if (!stopped) timer = setTimeout(next, name && done < 3 ? 500 : name && done < 99 ? 7_000 : 60_000);
      if (done === 99) done = 3;
    };
    timer = setTimeout(next, 800);
    return () => { stopped = true; clearTimeout(timer); };
  }, [entries, find]);
}
