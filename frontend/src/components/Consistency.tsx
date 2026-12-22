'use client';

import { useMemo } from 'react';
import { Flame } from 'lucide-react';
import { runOf, toAsk, trackedDays, type Answer } from '@/lib/consistency';
import { dayMonth, firstOpenDay, shortDate, today } from '@/lib/dates';
import { dayId, useCalorieDays, useTransactions } from '@/lib/notes';
import { go } from '@/lib/route';
import { insert, remove, useRows } from '@/lib/store';
import { showToast } from '@/lib/ui';
import { Count } from './ui';

type Tracker = 'calorie' | 'money';

const MARK_ID = { calorie: 'fa000000-0000-4000-8000-000000000000', money: 'fb000000-0000-4000-8000-000000000000' };
const WORDS = {
  calorie: { empty: 'Nothing logged on', none: 'I fasted', noted: 'Fasted on', add: 'Log food', later: 'Add what you ate below, or:' },
  money: { empty: 'No entry on', none: 'Nothing spent', noted: 'Nothing spent on', add: 'Add an entry', later: 'Add what you spent below, or:' },
};

const answer = (tracker: Tracker, date: string, a: Answer) =>
  insert('day_marks', { tracker, date, answer: a }, dayId(MARK_ID[tracker], date));
const unanswer = (tracker: Tracker, date: string) => remove('day_marks', dayId(MARK_ID[tracker], date));

/** Days written on, how the empty ones were explained, and the run they make. One per tracker. */
export function useConsistency(tracker: Tracker) {
  const days = useCalorieDays();
  const txs = useTransactions();
  const rows = useRows('day_marks');
  const now = today();
  return useMemo(() => {
    const written = new Set(tracker === 'calorie' ? [...days.values()].filter(d => d.foods.length).map(d => d.date) : txs.map(t => t.date));
    const marks = new Map(rows.filter(m => m.tracker === tracker && !written.has(m.date)).map(m => [m.date, m.answer] as const));
    const tracked = trackedDays([...written].filter(d => d <= now), marks);
    return { written, marks, tracked, run: runOf(tracked, now) };
  }, [tracker, days, txs, rows, now]);
}

/** The streak, and the question an empty day raises: on purpose, or forgotten? */
export function ConsistencyCard({ tracker, date }: { tracker: Tracker; date: string }) {
  const { written, marks, tracked, run } = useConsistency(tracker);
  const now = today();
  const w = WORDS[tracker];
  const open = toAsk(written, marks, now, firstOpenDay());
  const begun = [...written].some(d => d < date);
  // The day on screen first, when it is an empty one.
  const here = date < now && begun && !written.has(date) ? date : null;
  const asked = here ?? open[0];
  const said = asked ? marks.get(asked) : undefined;

  return (
    <section aria-label="Consistency" data-tour="consistency" className="card px-3.5 py-3">
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${run.current ? 'bg-good-soft text-good' : 'bg-raised text-muted'}`}>
          <Flame size={20} strokeWidth={2} aria-hidden className={run.current ? 'flame' : ''} style={{ '--heat': Math.min(1, run.current / 30) } as React.CSSProperties} />
        </span>
        <p className="min-w-0 flex-1 tabular-nums">
          <span className="block font-medium leading-snug">
            {run.current ? <><Count value={run.current} format={String} /> {run.current === 1 ? 'day' : 'days in a row'}</> : 'Start a streak'}
          </span>
          <span className="block text-[13px] leading-snug text-muted">
            {!run.current ? `${w.add} today to begin`
              : tracked.has(now) ? (run.current === 1 ? 'Began today' : `Every day since ${dayMonth(run.since!)}`)
              : `${w.add} today to make it ${run.current + 1}`}
          </span>
        </p>
        {run.best > 0 && <p className="shrink-0 text-right tabular-nums"><span className="block font-medium leading-snug">{run.best}</span><span className="block text-[13px] leading-snug text-muted">best</span></p>}
      </div>

      {asked && (
        <div key={asked + said} className="rise mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-3">
          {said === 'none' ? (
            <>
              <p className="text-[15px]">{w.noted} {shortDate(asked)}</p>
              <button className="min-h-[36px] px-1 text-[15px] font-medium text-good" onClick={() => unanswer(tracker, asked)}>Change</button>
            </>
          ) : (
            <>
              <p className="min-w-0 text-[15px] leading-snug">{said === 'forgot' ? w.later : `${w.empty} ${shortDate(asked)}.`}</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-soft !min-h-[40px] !px-3.5" onClick={() => {
                  answer(tracker, asked, 'none');
                  showToast(`${w.noted} ${shortDate(asked)}`, () => unanswer(tracker, asked));
                }}>{w.none}</button>
                {said !== 'forgot' && (
                  <button className="btn-soft !min-h-[40px] !px-3.5" onClick={() => { answer(tracker, asked, 'forgot'); if (asked !== date) go({ open: tracker, date: asked }); }}>I forgot</button>
                )}
                {!here && open.length > 1 && (
                  <button className="min-h-[40px] px-1 text-[15px] text-muted" onClick={() => {
                    open.forEach(d => answer(tracker, d, 'forgot'));
                    showToast(`${open.length} days left empty`, () => open.forEach(d => unanswer(tracker, d)));
                  }}>Forgot all {open.length}</button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
