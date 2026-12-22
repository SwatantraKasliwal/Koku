import { useSyncExternalStore } from 'react';
import { isTourId, type TourId } from './tours.ts';
import type { NoteType } from './types.ts';

// The whole app is one page at "/", with the view in the query string. That way the
// service worker needs a single cached document for every screen to open offline,
// and the phone's back button still works.

export interface Route {
  tab: 'all' | 'normal';
  note?: string;
  /**
   * calorie, money: the tracker, on `date` or today. normal: `note` is a fresh id,
   * saved at the first keystroke, so an unused new note leaves nothing behind.
   */
  open?: NoteType;
  date?: string;
  /** The tracker's monthly analysis instead of its page. */
  analysis?: boolean;
  settings?: boolean;
  /** The search over everything, on a page of its own. */
  search?: boolean;
  /** Weekly Rhythm: the week's register, its insights, or the list of habits. `date` picks the week or month. */
  rhythm?: RhythmView;
  /** Start this section's tour on arrival (from Settings). */
  tour?: TourId;
}

export type RhythmView = 'week' | 'insights' | 'habits';
const RHYTHM_VIEWS: readonly string[] = ['week', 'insights', 'habits'];

const EVENT = 'notepad:route';
let cachedSearch: string | undefined;
let cached: Route = { tab: 'all' };
const home = cached;

function read(): Route {
  if (window.location.search !== cachedSearch) {
    cachedSearch = window.location.search;
    const q = new URLSearchParams(cachedSearch);
    const tab = q.get('tab');
    const open = q.get('open');
    const date = q.get('date');
    const rhythm = q.get('rhythm');
    const tour = q.get('tour');
    cached = {
      tab: tab === 'normal' ? tab : 'all',
      note: q.get('note') ?? undefined,
      open: open === 'normal' || open === 'calorie' || open === 'money' ? open : undefined,
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
      analysis: q.has('analysis') || undefined,
      settings: q.has('settings') || undefined,
      search: q.has('search') || undefined,
      rhythm: rhythm !== null && RHYTHM_VIEWS.includes(rhythm) ? rhythm as RhythmView : undefined,
      tour: isTourId(tour) ? tour : undefined,
    };
  }
  return cached;
}

export const useRoute = () => useSyncExternalStore(
  fn => {
    window.addEventListener('popstate', fn);
    window.addEventListener(EVENT, fn);
    return () => { window.removeEventListener('popstate', fn); window.removeEventListener(EVENT, fn); };
  },
  read,
  () => home,
);

let depth = 0;

export function go(to: Partial<Route>, opts: { replace?: boolean } = {}) {
  const r = { tab: read().tab, ...to };
  const q = new URLSearchParams();
  if (r.tab !== 'all') q.set('tab', r.tab);
  if (r.note) q.set('note', r.note);
  if (r.open) q.set('open', r.open);
  if (r.date) q.set('date', r.date);
  if (r.analysis) q.set('analysis', '');
  if (r.settings) q.set('settings', '');
  if (r.search) q.set('search', '');
  if (r.rhythm) q.set('rhythm', r.rhythm);
  if (r.tour) q.set('tour', r.tour);
  const url = q.size ? `/?${q}` : '/';
  if (opts.replace) window.history.replaceState(null, '', url);
  else { window.history.pushState(null, '', url); depth++; }
  window.dispatchEvent(new Event(EVENT));
}

/** Back to the list: a real "back" when we came from it, so history doesn't pile up. */
export function goBack() {
  if (depth > 0) { depth--; window.history.back(); }
  else go({}, { replace: true });
}
