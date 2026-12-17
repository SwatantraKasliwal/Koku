import { useMemo } from 'react';
import { insert, getRows, useRows } from './store.ts';
import { addDays, longDate, monthOnly, monthStart, today } from './dates.ts';
import { sumDay } from './nutrition.ts';
import type { FoodEntry, Macros, Note, NutritionProfile, SupplementLog, Transaction } from './types.ts';

// The trackers are one section each. Underneath, calorie lines hang off a note per day
// and transactions off a note per month; those notes are made when first written to.

type Tracker = 'calorie' | 'money';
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
  total: Macros;
  /** The targets in force that day. */
  targets: Macros | null;
}

/** Every day with something written on it, by date. */
export function useCalorieDays(): Map<string, CalorieDay> {
  const notes = useRows('notes');
  const food = useRows('food_entries');
  const logs = useRows('supplement_logs');
  const profile = useRows('nutrition_profiles')[0];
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
    for (const f of food) { const date = dateOf.get(f.noteId); if (date) day(date).foods.push(f); }
    for (const l of logs) day(l.date).taken.push(l);
    for (const d of days.values()) d.total = sumDay(d.foods, d.taken);
    return days;
  }, [notes, food, logs, profile]);
}

/** Every transaction, oldest first. */
export function useTransactions(): Transaction[] {
  const notes = useRows('notes');
  const txs = useRows('transactions');
  return useMemo(() => {
    const live = new Set(notes.map(n => n.id));
    return txs.filter(t => live.has(t.noteId))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [notes, txs]);
}

/** Text a date can be searched by: "17 december 2026", "yesterday". */
export function dateWords(iso: string): string {
  const t = today();
  const near = iso === t ? 'today' : iso === addDays(t, -1) ? 'yesterday' : '';
  return `${iso} ${longDate(iso)} ${near}`.toLowerCase();
}
