import { daysOfMonth } from './dates.ts';
import type { DayTotal } from './nutrition.ts';
import type { Macros } from './types.ts';

/** What the analysis needs to know about a day. */
export interface DayFigures { total: Macros & Partial<DayTotal>; targets: Macros | null }

export type Verdict = 'within' | 'over' | 'fast' | 'missed' | 'open' | 'future' | 'before';

export interface MonthFigures {
  days: { date: string; cal: number; target: number; verdict: Verdict }[];
  logged: number;
  over: number;
  within: number;
  fasted: number;
  missed: number;
  /** Per logged day. */
  average: Macros;
  /** Of the same days. unsplit: fat whose kind isn't known. */
  finer: { fibre: number; sat: number; unsat: number; unsplit: number };
  averageTarget: Macros | null;
  /** Calories above target, averaged over the days that were over. */
  overBy: number;
  highest: { date: string; cal: number } | null;
}

const isLogged = (d?: DayFigures) => !!d && d.total.cal > 0;

/**
 * One calendar month. Days before the first one ever logged are 'before', not missed,
 * and today is 'open' until something is written: it isn't over yet.
 */
export function monthFigures(all: ReadonlyMap<string, DayFigures>, month: string, today: string, fasts: ReadonlySet<string> = new Set()): MonthFigures {
  let first = '9999';
  for (const [date, d] of all) if (date < first && isLogged(d)) first = date;

  const days = daysOfMonth(month).map(date => {
    const d = all.get(date);
    const cal = d?.total.cal ?? 0;
    const target = d?.targets?.cal ?? 0;
    const verdict: Verdict =
      date > today ? 'future'
      : isLogged(d) ? (target > 0 && cal > target ? 'over' : 'within')
      : fasts.has(date) ? 'fast'
      : date === today ? 'open'
      : date < first ? 'before' : 'missed';
    return { date, cal, target, verdict };
  });
  const is = (v: Verdict) => days.filter(d => d.verdict === v);
  const over = is('over');
  const logged = [...is('within'), ...over];
  const mean = (pick: (d: DayFigures) => number) =>
    logged.length ? Math.round(logged.reduce((s, d) => s + pick(all.get(d.date)!), 0) / logged.length) : 0;
  const macros = (pick: (d: DayFigures) => Macros | null): Macros => ({
    cal: mean(d => pick(d)?.cal ?? 0), protein: mean(d => pick(d)?.protein ?? 0),
    carbs: mean(d => pick(d)?.carbs ?? 0), fat: mean(d => pick(d)?.fat ?? 0),
  });
  const averageTarget = macros(d => d.targets);

  return {
    days, logged: logged.length, over: over.length, within: is('within').length, missed: is('missed').length, fasted: is('fast').length,
    average: macros(d => d.total),
    finer: { fibre: mean(d => d.total.fibre ?? 0), sat: mean(d => d.total.sat ?? 0), unsat: mean(d => d.total.unsat ?? 0), unsplit: mean(d => d.total.unsplit ?? 0) },
    averageTarget: averageTarget.cal > 0 ? averageTarget : null,
    overBy: over.length ? Math.round(over.reduce((s, d) => s + d.cal - d.target, 0) / over.length) : 0,
    highest: logged.reduce<MonthFigures['highest']>((top, d) => (!top || d.cal > top.cal ? { date: d.date, cal: d.cal } : top), null),
  };
}

/** A round number at or above the highest value, for the top of a chart. */
export function niceMax(n: number): number {
  if (n <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * unit).find(m => m >= n)!;
}
