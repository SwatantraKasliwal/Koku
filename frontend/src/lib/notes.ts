import { useMemo } from 'react';
import { insert, getRows, useRows } from './store.ts';
import { addDays, firstOpenDay, longDate, monthOnly, monthStart, today } from './dates.ts';
import { go } from './route.ts';
import { sumDay, type DayTotal } from './nutrition.ts';
import { completedEntry, useDetails } from './foodDetails.ts';
import type { FoodEntry, Macros, Note, NutritionProfile, SupplementLog, Transaction } from './types.ts';

// The trackers are one section each. Underneath, calorie lines hang off a note per day
// and transactions off a note per month; those notes are made when first written to.

type Tracker = 'calorie' | 'money';
/** For dates and ids: many times faster than localeCompare. */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const pageDate = (type: Tracker, date: string) => (type === 'money' ? monthStart(date) : date);

/** An id that says which day it is for: two devices writing the same day offline agree on it. */
export const dayId = (base: string, date: string) => base.slice(0, 28) + date.replaceAll('-', '');
const PAGE_ID = { calorie: 'ca000000-0000-4000-8000-000000000000', money: 'b0000000-0000-4000-8000-000000000000' };
export const WEIGHT_ID = 'ee000000-0000-4000-8000-000000000000';

/** The note that holds a date's lines, made if there is none yet. */
export function ensurePage(type: Tracker, date: string): string {
  const day = pageDate(type, date);
  const page = getRows('notes').find(n => n.type === type && n.date === day);
  if (page) return page.id;
  const profile = getRows('nutrition_profiles')[0];
  const targets = type === 'calorie' && profile ? targetsOf(profile) : null;
  return insert('notes', { type, title: '', content: '', date: day, targets }, dayId(PAGE_ID[type], day)).id;
}

/** A tracker on that day: its page while the day can be changed, else its analysis. */
export function openOn(type: Tracker, date: string) {
  const earliest = type === 'money' ? monthStart(firstOpenDay()) : firstOpenDay();
  go(date >= earliest && date <= today()
    ? { open: type, date: date === today() ? undefined : date }
    : { open: type, analysis: true, date });
}

export const TITLE = {
  calorie: () => 'Daily Nutrition',
  money: (month: string) => `${monthOnly(month)} Expenses`,
};

/** A written note's title, or its first line. */
export const titleOf = (n: Pick<Note, 'title' | 'content'>) =>
  n.title.trim() || n.content.trim().split('\n')[0].slice(0, 80) || 'Untitled note';

export const targetsOf = (p: NutritionProfile): Macros =>
  ({ cal: p.calTarget, protein: p.proteinTarget, carbs: p.carbTarget, fat: p.fatTarget });

export interface CalorieDay {
  date: string;
  foods: FoodEntry[];
  taken: SupplementLog[];
  total: DayTotal;
  /** The targets in force that day. */
  targets: Macros | null;
}

/** Every day with something written on it, by date. */
export function useCalorieDays(): Map<string, CalorieDay> {
  const notes = useRows('notes');
  const food = useRows('food_entries');
  const logs = useRows('supplement_logs');
  const profile = useRows('nutrition_profiles')[0];
  const details = useDetails();
  return useMemo(() => {
    const now = profile ? targetsOf(profile) : null;
    const days = new Map<string, CalorieDay>();
    const day = (date: string) => {
      let d = days.get(date);
      if (!d) days.set(date, d = { date, foods: [], taken: [], total: sumDay([]), targets: now });
      return d;
    };
    const dateOf = new Map<string, string>();
    for (const n of notes) {
      if (n.type !== 'calorie') continue;
      dateOf.set(n.id, n.date);
      if (n.targets) day(n.date).targets = n.targets;
    }
    for (const f of food) { const date = dateOf.get(f.noteId); if (date) day(date).foods.push(completedEntry(f)); }
    for (const l of logs) day(l.date).taken.push(l);
    for (const d of days.values()) d.total = sumDay(d.foods, d.taken);
    return days;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, food, logs, profile, details]);
}

/** Every transaction, oldest first. */
export function useTransactions(): Transaction[] {
  const notes = useRows('notes');
  const txs = useRows('transactions');
  return useMemo(() => {
    const live = new Set(notes.map(n => n.id));
    return txs.filter(t => live.has(t.noteId))
      .sort((a, b) => byText(a.date, b.date) || byText(a.createdAt, b.createdAt));
  }, [notes, txs]);
}

/** Text a date can be searched by: "17 december 2026", "yesterday". */
export function dateWords(iso: string): string {
  let long = spelled.get(iso);
  if (!long) spelled.set(iso, long = `${iso} ${longDate(iso)}`.toLowerCase());
  const t = today();
  return iso === t ? `${long} today` : iso === addDays(t, -1) ? `${long} yesterday` : long;
}
const spelled = new Map<string, string>();
