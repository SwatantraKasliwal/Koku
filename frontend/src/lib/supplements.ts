import { addDays } from './dates.ts';
import type { Supplement, SupplementLog } from './types.ts';

/** A supplement is owed every day from the day it was added until the day it is stopped. */
export const isDue = (s: Supplement, date: string) => s.startDate <= date && (!s.endDate || date <= s.endDate);

/** Due that day, or taken that day before it was stopped. */
export const onDay = (all: Supplement[], taken: SupplementLog[], date: string) =>
  all.filter(s => isDue(s, date) || taken.some(l => l.supplementId === s.id));

/** Last day before `date`, so it stops being due from `date` on and the past stays. */
export const stopBefore = (date: string) => addDays(date, -1);

export interface Adherence { name: string; taken: number; due: number }

/** Days taken out of days due, per supplement, over `days`. */
export function adherence(all: Supplement[], logs: SupplementLog[], days: string[]): Adherence[] {
  const on = new Set(logs.map(l => `${l.supplementId}/${l.date}`));
  return all.map(s => {
    const due = days.filter(d => isDue(s, d));
    return { name: s.name, taken: due.filter(d => on.has(`${s.id}/${d}`)).length, due: due.length };
  }).filter(a => a.due > 0);
}
