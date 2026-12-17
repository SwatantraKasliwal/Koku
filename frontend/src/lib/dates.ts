// Days are plain 'YYYY-MM-DD' strings in the user's own timezone.

const pad = (n: number) => String(n).padStart(2, '0');
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toISO(new Date());

// Noon, so a daylight-saving change can never shift the day.
const parse = (iso: string) => new Date(`${iso}T12:00:00`);

export function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** How many days back the trackers can be opened and filled in. */
export const PAST_DAYS = 7;
export const firstOpenDay = () => addDays(today(), -PAST_DAYS);
/** The nearest day the trackers may open: never the future, never past the window. */
export function openDay(iso: string = today()): string {
  const max = today(), min = firstOpenDay();
  return iso > max ? max : iso < min ? min : iso;
}

const fmt = (opts: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-IN', opts);
  return (iso: string) => f.format(parse(iso));
};
export const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
export function monthEnd(iso: string): string {
  const d = parse(monthStart(iso));
  d.setMonth(d.getMonth() + 1, 0);
  return toISO(d);
}

export function addMonths(iso: string, n: number): string {
  const d = parse(monthStart(iso));
  d.setMonth(d.getMonth() + n);
  return toISO(d);
}
/** Every day of the month, first to last. */
export function daysOfMonth(iso: string): string[] {
  const first = monthStart(iso);
  return Array.from({ length: Number(monthEnd(iso).slice(8)) }, (_, i) => addDays(first, i));
}
/** 0 = Sunday. */
export const weekday = (iso: string) => parse(iso).getDay();
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

export const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dayMonth = fmt({ day: 'numeric', month: 'short' });
export const shortDate = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
export const monthName = fmt({ month: 'long', year: 'numeric' });
export const monthShort = fmt({ month: 'short' });
export const dayLetter = fmt({ weekday: 'narrow' });
export const monthOnly = fmt({ month: 'long' });

export function relativeDate(iso: string): string {
  const t = today();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  return shortDate(iso);
}
