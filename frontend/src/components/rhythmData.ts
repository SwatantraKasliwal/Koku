'use client';

import { useMemo } from 'react';
import { goalFor, supplementDays, weekOf, type HabitData } from '@/lib/habits';
import { dayId } from '@/lib/notes';
import { getRows, insert, remove, restore, update, useRows } from '@/lib/store';
import { showToast } from '@/lib/ui';
import type { Habit, HabitCategory, HabitGoal, HabitLink, HabitLog, HabitState, HabitStatus } from '@/lib/types';
import { useConsistency } from './Consistency';

// Weekly Rhythm's rows, put together per habit, and every change to them. Ids are made from
// the habit and the day or week, so two devices writing the same day offline agree on one row.

const byWeek = (a: HabitGoal, b: HabitGoal) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0);
const byDate = (a: HabitState, b: HabitState) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const NONE: ReadonlySet<string> = new Set();

function group<T extends { habitId: string }>(rows: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) { const l = out.get(r.habitId); if (l) l.push(r); else out.set(r.habitId, [r]); }
  return out;
}

/** Every habit with its goals, states and days, oldest habit first. */
export function useHabitData(): HabitData[] {
  const habits = useRows('habits');
  const goals = useRows('habit_goals');
  const states = useRows('habit_states');
  const logs = useRows('habit_logs');
  const weights = useRows('weight_logs');
  const supplements = useRows('supplements');
  const taken = useRows('supplement_logs');
  const food = useConsistency('calorie').tracked;
  const money = useConsistency('money').tracked;
  const linked = habits.some(h => h.link);

  return useMemo(() => {
    const auto: Record<HabitLink, ReadonlySet<string>> = linked
      ? { food, money, weight: new Set(weights.map(w => w.date)), supplements: supplementDays(supplements, taken) }
      : { food: NONE, money: NONE, weight: NONE, supplements: NONE };
    const g = group(goals), s = group(states), l = group(logs);
    return habits.map(habit => ({
      habit,
      goals: [...(g.get(habit.id) ?? [])].sort(byWeek),
      states: [...(s.get(habit.id) ?? [])].sort(byDate),
      logs: new Map((l.get(habit.id) ?? []).map((x: HabitLog) => [x.date, x.status] as const)),
      auto: habit.link ? auto[habit.link] : NONE,
    }));
  }, [habits, goals, states, logs, weights, supplements, taken, food, money, linked]);
}

export interface HabitInput {
  name: string;
  description: string;
  category: HabitCategory;
  link: HabitLink | null;
  startDate: string;
  target: number;
  weekdays: number;
}

const setGoal = (habitId: string, week: string, target: number, weekdays: number) =>
  insert('habit_goals', { habitId, weekStart: week, target, weekdays }, dayId(habitId, week));

export function createHabit(i: HabitInput): Habit {
  const h = insert('habits', { name: i.name, description: i.description, category: i.category, startDate: i.startDate, link: i.link });
  setGoal(h.id, weekOf(i.startDate), i.target, i.weekdays);
  return h;
}

/** Until a habit has a day on record, its start may still move. */
export const canMoveStart = (d: HabitData, today: string) => d.habit.startDate > today || d.logs.size === 0;

/** A new goal holds from this week on (or from the first week, if it hasn't begun): earlier weeks keep theirs. */
export function editHabit(d: HabitData, i: HabitInput, today: string) {
  const h = d.habit;
  const moved = i.startDate !== h.startDate && canMoveStart(d, today);
  update('habits', h.id, { name: i.name, description: i.description, category: i.category, link: i.link, ...(moved ? { startDate: i.startDate } : {}) });
  if (moved) {
    for (const g of d.goals) remove('habit_goals', g.id);
    setGoal(h.id, weekOf(i.startDate), i.target, i.weekdays);
    return;
  }
  const start = weekOf(h.startDate), now = weekOf(today);
  const week = now > start ? now : start;
  const current = goalFor(d.goals, week);
  if (!current || current.target !== i.target || current.weekdays !== i.weekdays) setGoal(h.id, week, i.target, i.weekdays);
}

const WORDS: Record<HabitStatus, string> = { active: 'back on', paused: 'paused', archived: 'archived' };

/** From today on. Days already past keep the status they had. */
export function setStatus(h: Habit, status: HabitStatus, today: string) {
  const id = dayId(h.id, today);
  const before = getRows('habit_states').find(s => s.id === id);
  insert('habit_states', { habitId: h.id, date: today, status }, id);
  showToast(`${h.name} ${WORDS[status]}`, () => {
    if (before) insert('habit_states', { habitId: h.id, date: today, status: before.status }, id);
    else remove('habit_states', id);
  });
}

export function deleteHabit(h: Habit) {
  remove('habits', h.id);
  showToast(`“${h.name.slice(0, 30)}” deleted`, () => restore('habits', h.id));
}

const logOf = (h: Habit, date: string) => getRows('habit_logs').find(l => l.id === dayId(h.id, date));

/** Done ⇄ not done. Returns whether it is now done. */
export function toggleDone(h: Habit, date: string): boolean {
  const id = dayId(h.id, date);
  if (logOf(h, date)?.status === 'done') { remove('habit_logs', id); return false; }
  insert('habit_logs', { habitId: h.id, date, status: 'done' }, id);
  return true;
}

/** Rest day ⇄ nothing. Returns whether it is now a rest day. */
export function toggleRest(h: Habit, date: string): boolean {
  const id = dayId(h.id, date);
  const before = logOf(h, date);
  if (before?.status === 'rest') { remove('habit_logs', id); return false; }
  insert('habit_logs', { habitId: h.id, date, status: 'rest' }, id);
  return true;
}

/** Puts a day back as it was before a change, for Undo. */
export function restoreDay(h: Habit, date: string, was: 'done' | 'rest' | undefined) {
  const id = dayId(h.id, date);
  if (was) insert('habit_logs', { habitId: h.id, date, status: was }, id);
  else if (logOf(h, date)) remove('habit_logs', id);
}
