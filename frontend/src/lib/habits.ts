import { addDays, daysBetween, monthEnd, monthStart, weekday } from './dates.ts';
import { isDue } from './supplements.ts';
import type { Habit, HabitCategory, HabitGoal, HabitLink, HabitState, HabitStatus, Supplement, SupplementLog } from './types.ts';

// Weekly Rhythm, after the Weekly Rhythm Register of The Compound Effect: a goal of so many
// times a week per habit, the days it was done, and what that adds up to over weeks and months.
//
// Weeks run Monday to Sunday. A habit's goal and status are dated rows, so a week is always
// judged by the goal it had then. Nothing here touches storage.

export const CATEGORIES: readonly { value: HabitCategory; label: string }[] = [
  { value: 'fitness', label: 'Fitness' },
  { value: 'health', label: 'Health' },
  { value: 'learning', label: 'Learning' },
  { value: 'productivity', label: 'Productivity' },
  { value: 'growth', label: 'Personal growth' },
  { value: 'finance', label: 'Finance' },
  { value: 'other', label: 'Other' },
];
export const categoryName = (c: HabitCategory) => CATEGORIES.find(x => x.value === c)?.label ?? 'Other';

/** Parts of the app that already record that something was done, so it needn't be ticked twice. */
export const LINKS: Record<HabitLink, { label: string; detail: string }> = {
  food:        { label: 'Calories', detail: 'Done on days with food logged, or marked as a fast' },
  money:       { label: 'Money', detail: 'Done on days with a transaction, or marked as nothing spent' },
  weight:      { label: 'Weight', detail: 'Done on days a weight is recorded' },
  supplements: { label: 'Supplements', detail: 'Done on days every supplement due is ticked' },
};

/** A start for someone with no habits yet. */
export const SUGGESTIONS: readonly { name: string; category: HabitCategory; target: number }[] = [
  { name: 'Workout', category: 'fitness', target: 5 },
  { name: 'Reading', category: 'learning', target: 7 },
  { name: 'Meditation', category: 'health', target: 4 },
  { name: 'Walking', category: 'fitness', target: 7 },
  { name: 'Weekly planning', category: 'productivity', target: 1 },
];

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** 0 = Monday … 6 = Sunday. */
export const dayIndex = (iso: string) => (weekday(iso) + 6) % 7;
/** The Monday of the week a day is in. */
export const weekOf = (iso: string) => addDays(iso, -dayIndex(iso));
export const weekDates = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const bitCount = (n: number) => { let c = 0; for (let b = n; b; b &= b - 1) c++; return c; };
/** weekdays 0 = any day of the week. */
export const isScheduled = (weekdays: number, iso: string) => weekdays === 0 || (weekdays & (1 << dayIndex(iso))) !== 0;

/** "5 times a week", "Mon, Wed, Fri". */
export function goalText(target: number, weekdays: number): string {
  if (weekdays === 127) return 'Every day';
  if (weekdays) return DAY_NAMES.filter((_, i) => weekdays & (1 << i)).join(', ');
  return target === 7 ? 'Every day' : target === 1 ? 'Once a week' : `${target} times a week`;
}

/** Everything known about one habit. goals by weekStart and states by date, oldest first. */
export interface HabitData {
  habit: Habit;
  goals: HabitGoal[];
  states: HabitState[];
  logs: ReadonlyMap<string, 'done' | 'rest'>;
  /** Days another part of the app shows it was done (habit.link). */
  auto: ReadonlySet<string>;
}

/** The goal in force in a week: the latest that began on or before it. */
export function goalFor(goals: readonly HabitGoal[], week: string): HabitGoal | null {
  let found: HabitGoal | null = null;
  for (const g of goals) { if (g.weekStart <= week) found = g; else break; }
  return found;
}

/** Status on a day: the latest change on or before it. Active until the first one. */
export function statusOn(states: readonly HabitState[], date: string): HabitStatus {
  let s: HabitStatus = 'active';
  for (const x of states) { if (x.date <= date) s = x.status; else break; }
  return s;
}

/**
 * done     counted (auto: shown by another part of the app)
 * rest     left out on purpose: lowers what the week can ask, never a miss
 * missed   a chosen day gone by without it
 * empty    a day gone by without it, when any days will do
 * open     today, not yet
 * future   still to come
 * off      not one of the chosen days
 * inactive paused or archived that day
 * before   before the habit began
 */
export type DayState = 'done' | 'rest' | 'missed' | 'empty' | 'open' | 'future' | 'off' | 'inactive' | 'before';
export interface DayCell { date: string; state: DayState; auto: boolean }

export interface WeekResult {
  habitId: string;
  week: string;
  /** The goal as set, and the days it names (0 = any). */
  target: number;
  weekdays: number;
  /** What the week could ask: the goal, less days before the start, paused or rested. */
  goal: number;
  achieved: number;
  /** achieved − goal. */
  net: number;
  /** achieved / goal; past 1 when the goal was beaten. null when nothing was asked. */
  rate: number | null;
  finished: boolean;
  days: DayCell[];
}

export function weekResult(d: HabitData, week: string, today: string): WeekResult {
  const g = goalFor(d.goals, week);
  const target = g?.target ?? 0, weekdays = g?.weekdays ?? 0;
  let available = 0, achieved = 0;
  const days = weekDates(week).map((date): DayCell => {
    const log = d.logs.get(date);
    const auto = d.auto.has(date);
    const done = auto || log === 'done';
    const scheduled = isScheduled(weekdays, date);
    let state: DayState;
    if (!g || date < d.habit.startDate) state = 'before';
    else {
      const active = statusOn(d.states, date) === 'active';
      if (active && scheduled && (done || log !== 'rest')) available++;
      if (done) { achieved++; state = 'done'; }
      else if (!active) state = 'inactive';
      else if (log === 'rest') state = 'rest';
      else if (!scheduled) state = 'off';
      else if (date > today) state = 'future';
      else if (date === today) state = 'open';
      else state = weekdays ? 'missed' : 'empty';
    }
    return { date, state, auto: done && auto && log !== 'done' };
  });
  const goal = weekdays ? available : Math.min(target, available);
  return {
    habitId: d.habit.id, week, target, weekdays, goal, achieved, net: achieved - goal,
    rate: goal > 0 ? achieved / goal : null,
    finished: addDays(week, 6) < today,
    days,
  };
}

/** Whether a habit belongs on a week's register: active some day of it, or done in it. */
export const shownIn = (r: WeekResult) =>
  r.achieved > 0 || r.days.some(c => c.state !== 'before' && c.state !== 'inactive');

export interface Totals {
  goal: number;
  /** Every completion, extras included. */
  achieved: number;
  /** Completions up to each goal: extras on one habit never make up for another. */
  capped: number;
  /** capped / goal. null when nothing was asked. */
  rate: number | null;
  /** Goals that were reached, out of `entries` (habit-weeks that asked something). */
  met: number;
  entries: number;
  /** Completions still short of their goals. */
  remaining: number;
}

export function totals(results: readonly WeekResult[]): Totals {
  let goal = 0, achieved = 0, capped = 0, met = 0, entries = 0;
  for (const r of results) {
    achieved += r.achieved;
    if (r.goal <= 0) continue;
    entries++;
    goal += r.goal;
    capped += Math.min(r.achieved, r.goal);
    if (r.achieved >= r.goal) met++;
  }
  return { goal, achieved, capped, rate: goal ? capped / goal : null, met, entries, remaining: goal - capped };
}

export const percent = (rate: number | null) => (rate === null ? '–' : `${Math.round(rate * 100)}%`);

// ─── Months ─────────────────────────────────────────────────────────────────

/** A week belongs to the month its Thursday is in, so each week is counted in one month only. */
export const monthOfWeek = (week: string) => monthStart(addDays(week, 3));

export function weeksOfMonth(month: string): string[] {
  const first = monthStart(month), last = monthEnd(month);
  let w = weekOf(first);
  if (addDays(w, 3) < first) w = addDays(w, 7);
  const out: string[] = [];
  for (; addDays(w, 3) <= last; w = addDays(w, 7)) out.push(w);
  return out;
}

export interface WeekTotals extends Totals { week: string; finished: boolean }
export interface RankRow { habit: Habit; goal: number; capped: number; achieved: number; rate: number }
export interface Introduced { habit: Habit; status: HabitStatus; rate: number | null }
export interface Stopped { habit: Habit; status: 'paused' | 'archived'; now: HabitStatus; date: string; lastActive: string; days: number }
export type Trend = 'up' | 'down' | 'steady';

export interface MonthReport {
  /** Every week of the month up to the current one. */
  weeks: WeekTotals[];
  /** Weeks the figures count: the finished ones, or the current one alone until one is. */
  counted: string[];
  partial: boolean;
  overall: Totals;
  /** Habits that asked something in the counted weeks. */
  habits: number;
  ranking: RankRow[];
  introduced: Introduced[];
  stopped: Stopped[];
  trend: Trend | null;
}

/** First half of the weeks against the second: five points either way is a change. */
export function trendOf(rates: readonly number[]): Trend | null {
  if (rates.length < 2) return null;
  const half = Math.floor(rates.length / 2);
  const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const diff = mean(rates.slice(rates.length - half)) - mean(rates.slice(0, half));
  return diff >= 0.05 ? 'up' : diff <= -0.05 ? 'down' : 'steady';
}

export function monthReport(all: readonly HabitData[], month: string, today: string): MonthReport {
  const now = weekOf(today);
  const weeks = weeksOfMonth(month).filter(w => w <= now);
  const done = weeks.filter(w => addDays(w, 6) < today);
  const counted = done.length ? done : weeks;
  const results = all.map(d => ({ d, weeks: weeks.map(w => weekResult(d, w, today)) }));

  const weekly = weeks.map((week, i) => ({ week, finished: addDays(week, 6) < today, ...totals(results.map(r => r.weeks[i])) }));
  const inCount = (r: WeekResult) => counted.includes(r.week);
  const overall = totals(results.flatMap(r => r.weeks.filter(inCount)));

  const ranking: RankRow[] = [];
  let habits = 0;
  for (const { d, weeks: ws } of results) {
    const t = totals(ws.filter(inCount));
    if (!t.goal) continue;
    habits++;
    ranking.push({ habit: d.habit, goal: t.goal, capped: t.capped, achieved: t.achieved, rate: t.capped / t.goal });
  }
  ranking.sort((a, b) => b.rate - a.rate || b.achieved - a.achieved || a.habit.name.localeCompare(b.habit.name));

  const last = monthEnd(month);
  const introduced = all
    .filter(d => monthStart(d.habit.startDate) === monthStart(month) && d.habit.startDate <= today)
    .map(d => ({ habit: d.habit, status: statusOn(d.states, today), rate: habitHistory(d, today).overall.rate }));

  const stopped: Stopped[] = [];
  for (const d of all) {
    const s = d.states.filter(x => x.date >= monthStart(month) && x.date <= last && x.date <= today).at(-1);
    if (!s || s.status === 'active') continue;
    const lastActive = addDays(s.date, -1);
    stopped.push({
      habit: d.habit, status: s.status, now: statusOn(d.states, today), date: s.date, lastActive,
      days: Math.max(0, daysBetween(d.habit.startDate, lastActive) + 1),
    });
  }

  return {
    weeks: weekly, counted, partial: !done.length && weeks.length > 0, overall, habits, ranking, introduced, stopped,
    trend: trendOf(weekly.filter(w => w.finished && w.rate !== null).map(w => w.rate!)),
  };
}

// ─── One habit over its whole life ──────────────────────────────────────────

export interface HabitHistory {
  weeks: WeekResult[];
  /** Over finished weeks, or the current one alone until one is. */
  overall: Totals;
  months: { month: string; totals: Totals }[];
  done: number;
  /** Days it was active, from its start to today. */
  activeDays: number;
  status: HabitStatus;
}

export function habitHistory(d: HabitData, today: string): HabitHistory {
  const weeks: WeekResult[] = [];
  for (let w = weekOf(d.habit.startDate), now = weekOf(today); w <= now; w = addDays(w, 7)) weeks.push(weekResult(d, w, today));
  const finished = weeks.filter(r => r.finished);
  const overall = totals(finished.length ? finished : weeks);

  const byMonth = new Map<string, WeekResult[]>();
  for (const r of weeks) {
    const m = monthOfWeek(r.week);
    const list = byMonth.get(m);
    if (list) list.push(r); else byMonth.set(m, [r]);
  }
  const months = [...byMonth].map(([month, rs]) => {
    const f = rs.filter(r => r.finished);
    return { month, totals: totals(f.length ? f : rs) };
  });

  let activeDays = 0;
  for (let day = d.habit.startDate; day <= today; day = addDays(day, 1)) if (statusOn(d.states, day) === 'active') activeDays++;
  return {
    weeks, overall, months, done: weeks.reduce((s, r) => s + r.achieved, 0), activeDays, status: statusOn(d.states, today),
  };
}

// ─── Done elsewhere in the app ──────────────────────────────────────────────

/** Days every supplement due was taken (and at least one was due). */
export function supplementDays(supplements: readonly Supplement[], logs: readonly SupplementLog[]): Set<string> {
  const taken = new Map<string, Set<string>>();
  for (const l of logs) {
    const s = taken.get(l.date);
    if (s) s.add(l.supplementId); else taken.set(l.date, new Set([l.supplementId]));
  }
  const out = new Set<string>();
  for (const [date, ids] of taken) {
    const due = supplements.filter(s => isDue(s, date));
    if (due.length && due.every(s => ids.has(s.id))) out.add(date);
  }
  return out;
}

/** How the current week stands, in words that point forward. */
export function weekNote(r: WeekResult, today: string): string {
  if (r.goal <= 0) {
    const why = r.days.some(c => c.state === 'inactive') ? 'Paused' : 'Nothing asked this week';
    return r.achieved ? `${why} · ${r.achieved} done` : why;
  }
  if (r.achieved > r.goal) return `Goal beaten by ${r.achieved - r.goal}`;
  if (r.achieved === r.goal) return 'Goal reached';
  const toGo = r.goal - r.achieved;
  if (r.finished) return `${r.achieved} of ${r.goal}`;
  const left = r.days.filter(c => c.date >= today && (c.state === 'open' || c.state === 'future')).length;
  if (left === 0) return `${toGo} short this week`;
  return `${toGo} to go · ${left} ${left === 1 ? 'day' : 'days'} left`;
}
