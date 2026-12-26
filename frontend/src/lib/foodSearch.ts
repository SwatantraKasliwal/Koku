import { useEffect, useMemo, useState } from 'react';
import { api } from './api.ts';
import { covers, foodKey, isConfident, localSuggestions, parseLine, resolved, words, type Food, type OwnFoods } from './foodLine.ts';
import { getRows, update, useRows } from './store.ts';
import { completed, useDetailLookups } from './foodDetails.ts';
import { searchWeb } from './webFood.ts';

// Food lookup. The browser asks the public databases itself (webFood.ts). Koku's server adds
// the shared food table while typing, and is the backup when the web finds nothing or can't be reached.

interface FoodResult { name: string; caloriesPer100g: number; protein: number; carbs: number; fat: number; fibre?: number; saturated?: number | null; source?: string }

interface Found { foods: Food[]; corrected: string | null }

async function search(name: string, fast: boolean, signal?: AbortSignal): Promise<Found> {
  const { results, corrected } = await api<{ results: FoodResult[]; corrected: string | null }>(
    `/foods/search?q=${encodeURIComponent(name)}${fast ? '&fast=1' : ''}`, { signal });
  return {
    corrected,
    foods: results.map(f => ({
      name: f.name,
      // A packaged food without fibre on record is stored as 0: not known, rather than none.
      per100: { cal: f.caloriesPer100g, protein: f.protein, carbs: f.carbs, fat: f.fat, fibre: f.fibre || (f.source === 'openfoodfacts' ? null : f.fibre), sat: f.saturated },
      from: 'database' as const,
    })),
  };
}

/** The web first, the server when it knows nothing or can't be reached. */
async function searchFull(name: string, signal?: AbortSignal): Promise<Found> {
  const foods = await searchWeb(name, signal).catch(() => [] as Food[]);
  return foods.length ? { foods, corrected: null } : search(name, false, signal);
}

// Full answers of this session, so going back a letter is instant.
const answers = new Map<string, Found>();

/** What the last answer found that still fits: shown until this word's own answer is here. */
const kept = (query: string, last: Found) => (answers.get(query.slice(0, -1)) ?? last).foods.filter(f => covers(words(query), f.name));

/**
 * Suggestions for what is being typed: this device's at once, the shared food table's after
 * 120 ms, the nutrition databases' once typing pauses. A slow answer
 * to an older query is dropped.
 */
export function useSuggestions(name: string, own: OwnFoods) {
  const query = name.trim().toLowerCase();
  const [remote, setRemote] = useState<Found & { query: string; done: boolean }>({ query: '', foods: [], corrected: null, done: true });

  useEffect(() => {
    if (query.length < 2 || answers.has(query)) return;
    const ctrl = new AbortController();
    const run = (fast: boolean) => (fast ? search(query, true, ctrl.signal) : searchFull(query, ctrl.signal))
      .then(found => {
        if (ctrl.signal.aborted) return;
        setRemote(r => {
          // What is on screen stays where it is, and the rest joins below: no dish moves away from under a finger.
          const shown = r.query === query ? r.foods : kept(query, r).slice(0, 6);
          // The web may answer before the server's own table: whichever is last joins below.
          const settled = r.query === query && r.done;
          const all = { corrected: settled ? r.corrected : found.corrected, foods: [...shown, ...found.foods.filter(f => !shown.some(s => s.name === f.name))] };
          const done = settled || !fast;
          if (done) answers.set(query, all);
          return { ...all, query, done };
        });
      })
      .catch(() => {
        if (!ctrl.signal.aborted && !fast) setRemote(r => ({ ...(r.query === query ? r : { query, foods: [], corrected: null }), done: true }));
      });
    const quick = setTimeout(() => run(true), 120);
    const full = setTimeout(() => run(false), 450);
    return () => { clearTimeout(quick); clearTimeout(full); ctrl.abort(); };
  }, [query]);

  return useMemo(() => {
    if (!query) return { foods: [], corrected: null, searching: false };
    const known = answers.get(query);
    const now = known ? { ...known, done: true } : remote.query === query ? remote
      // The list must not empty between letters.
      : { foods: kept(query, remote), corrected: null, done: false };
    const out = new Map<string, Food>();
    const add = (f: Food) => { const k = f.name.toLowerCase(); if (!out.has(k)) out.set(k, f); };
    localSuggestions(query, own).forEach(add);
    // A word that names dishes here ("boil") needs no other spelling ("oil").
    const corrected = out.size ? null : now.corrected;
    if (corrected) localSuggestions(corrected, own, 3).forEach(add);
    now.foods.filter(f => corrected || !now.corrected || covers(words(query), f.name)).forEach(add);
    return {
      foods: [...out.values()].slice(0, 15),
      corrected,
      searching: query.length >= 2 && navigator.onLine && !now.done,
    };
  }, [query, own, remote]);
}

/**
 * The dish a name means, to be used unasked. The web's answer only if it is that very name:
 * "apple" also finds apple pie. Otherwise the server's ranking decides.
 */
async function findOne(name: string): Promise<Food | undefined> {
  const web = await searchWeb(name).catch(() => null);
  const plain = web?.find(f => foodKey(f.name.replace(/\([^)]*\)$/, '')) === foodKey(name));
  if (plain) return plain;
  try {
    return (await search(name, false)).foods[0];
  } catch (err) {
    if (web === null) throw err;
    return undefined;
  }
}

/** Dishes to read fibre and saturated fat from. */
async function findDetails(name: string): Promise<Food[]> {
  const web = await searchWeb(name).catch(() => null);
  if (web?.some(f => f.per100.sat != null)) return web;
  return [...(web ?? []), ...(await search(name, false)).foods];
}
/** Fills in fibre and the kinds of fat of dishes written without them. */
export const useMissingDetails = () => useDetailLookups(useRows('food_entries'), findDetails);

const looking = new Set<string>();

async function lookUp(id: string) {
  const entry = getRows('food_entries').find(e => e.id === id);
  if (!entry || looking.has(id)) return;
  looking.add(id);
  try {
    const name = parseLine(entry.text).name;
    const best = name.length >= 2 ? await findOne(name) : undefined;
    const now = getRows('food_entries').find(e => e.id === id);
    if (now?.status !== 'pending' || now.text !== entry.text) return;   // edited meanwhile
    // Only a match with every word is used unasked; a wrong guess is worse than asking.
    update('food_entries', id, best && isConfident(name, best) ? resolved(entry.text, { ...best, per100: completed(best.name, best.per100) }) : { status: 'unknown' });
  } catch {
    // Offline or the search is down: the line stays pending and is tried again.
  } finally {
    looking.delete(id);
  }
}

/** Finish lines that were written before their nutrition was known (e.g. offline). */
export function usePendingLookups() {
  const entries = useRows('food_entries');
  const ids = entries.filter(e => e.status === 'pending').map(e => e.id).join(' ');
  useEffect(() => {
    if (!ids) return;
    const run = () => { if (navigator.onLine) ids.split(' ').forEach(id => { void lookUp(id); }); };
    run();
    window.addEventListener('online', run);
    const retry = setInterval(run, 30_000);
    return () => { window.removeEventListener('online', run); clearInterval(retry); };
  }, [ids]);
}
