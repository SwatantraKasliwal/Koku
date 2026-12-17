import { addDays } from './dates.ts';

/** 'none': a fast, or nothing spent, so the day counts. 'forgot': it doesn't, and isn't asked about again. */
export type Answer = 'none' | 'forgot';
export type Marks = ReadonlyMap<string, Answer>;

export interface Run { current: number; best: number; /** First day of the current run. */ since: string | null }

/** Days tracked in a row: the run up to now (today may still be open), and the longest ever. */
export function runOf(tracked: ReadonlySet<string>, today: string): Run {
  let current = 0, since: string | null = null;
  for (let d = tracked.has(today) ? today : addDays(today, -1); tracked.has(d); d = addDays(d, -1)) { current++; since = d; }
  let best = 0, run = 0, previous = '';
  for (const date of [...tracked].sort()) {
    run = previous && addDays(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return { current, best, since };
}

/** Days with entries, and those marked as having none on purpose. */
export const trackedDays = (written: Iterable<string>, marks: Marks): Set<string> =>
  new Set([...written, ...[...marks].filter(([, a]) => a === 'none').map(([d]) => d)]);

/**
 * Empty days to ask about, latest first: from `oldest` to yesterday, after tracking began.
 * Someone coming back after a long break isn't questioned until they track a day again.
 */
export function toAsk(written: ReadonlySet<string>, marks: Marks, today: string, oldest: string): string[] {
  let first = '9999', active = false;
  for (const d of written) { if (d < first) first = d; if (d >= oldest) active = true; }
  const out: string[] = [];
  if (!active) return out;
  for (let d = addDays(today, -1); d >= oldest && d > first; d = addDays(d, -1)) {
    if (!written.has(d) && !marks.has(d)) out.push(d);
  }
  return out;
}
