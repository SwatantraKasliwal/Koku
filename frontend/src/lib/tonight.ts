import { weekOf, weekResult, type HabitData } from './habits.ts';

/**
 * The 22:30 reminder is written on the device, from the notebook it holds: the server
 * only says "it's time" and can't read anything to say more. The app keeps two messages
 * ready in IndexedDB, and the service worker (public/sw.js) shows one of them:
 *
 *   today  if this summary was made today: what is still missing, or that all is done
 *   empty  for a day the app wasn't opened: nothing logged yet
 */
export interface Message { title: string; body: string }
export interface Tonight { date: string; today: Message; empty: Message }

export interface DayFacts {
  today: string;
  /** Food tracked at all: a calorie target or any day logged. */
  tracksFood: boolean;
  /** Food written today, or the day marked as a fast. */
  foodDone: boolean;
  kcal: number;
  habits: readonly HabitData[];
}

/** Habits still open today whose week isn't already won. */
export function openHabits(habits: readonly HabitData[], today: string): string[] {
  const week = weekOf(today);
  const out: string[] = [];
  for (const d of habits) {
    const r = weekResult(d, week, today);
    const cell = r.days.find(c => c.date === today);
    if (cell?.state === 'open' && r.achieved < r.goal) out.push(d.habit.name);
  }
  return out;
}

/** Habits that ask for something some day this week: the ones worth a reminder at all. */
const liveHabits = (habits: readonly HabitData[], today: string) =>
  habits.filter(d => weekResult(d, weekOf(today), today).goal > 0).length;

const names = (list: readonly string[]) =>
  list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
const kcalText = (n: number) => `${Math.round(n).toLocaleString('en-IN')} kcal`;

export function tonight(f: DayFacts): Tonight {
  const live = liveHabits(f.habits, f.today);
  const open = openHabits(f.habits, f.today);
  const food = f.tracksFood;
  const TITLE = 'Before you sleep';

  let today: Message;
  if (!food && !live) today = { title: 'Koku', body: 'Anything to note from today?' };
  else if ((!food || f.foodDone) && !open.length) {
    const parts = [food && (f.kcal > 0 ? `${kcalText(f.kcal)} logged` : 'Food marked'), live && 'every habit ticked'].filter(Boolean);
    today = { title: 'All done today ✓', body: `${parts.join(' and ')}. See you tomorrow.`.replace(/^./, c => c.toUpperCase()) };
  } else if (food && !f.foodDone && open.length) {
    today = { title: TITLE, body: `No meals logged today, and ${open.length === 1 ? `${open[0]} is` : `${open.length} habits are`} still open${open.length > 1 ? `: ${names(open)}` : ''}.` };
  } else if (food && !f.foodDone) {
    today = { title: TITLE, body: 'No meals logged today. Add what you ate, or mark the day as a fast.' };
  } else {
    today = { title: TITLE, body: open.length === 1 ? `${open[0]} is still open today.` : `${open.length} habits still open today: ${names(open)}.` };
  }

  const empty: Message = food && live
    ? { title: TITLE, body: 'Nothing logged today yet. Add your meals and tick your habits.' }
    : food ? { title: TITLE, body: 'No meals logged today. Add what you ate, or mark the day as a fast.' }
    : live ? { title: TITLE, body: 'Your habits are waiting to be ticked today.' }
    : { title: 'Koku', body: 'Anything to note from today?' };

  return { date: f.today, today, empty };
}

// ─── On the device ──────────────────────────────────────────────────────────

/** Shared with sw.js: one small database for the device, not for a user. */
const DB = 'notepad-device';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function write(fn: (s: IDBObjectStore) => void) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export const saveTonight = (t: Tonight) => write(s => s.put(t, 'tonight'));
export const clearTonight = () => write(s => s.delete('tonight'));
