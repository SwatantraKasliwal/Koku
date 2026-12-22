'use client';

import { useMemo, useRef, useState } from 'react';
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Link2, Minus, Pause, Plus } from 'lucide-react';
import { addDays, dayLetter, dayMonth, firstOpenDay, shortDate, today } from '@/lib/dates';
import {
  categoryName, DAY_NAMES, goalText, LINKS, percent, shownIn, statusOn, SUGGESTIONS, totals, weekNote, weekOf, weekResult,
  type DayCell, type DayState, type HabitData, type WeekResult,
} from '@/lib/habits';
import { go, type RhythmView } from '@/lib/route';
import { showToast } from '@/lib/ui';
import type { HabitCategory } from '@/lib/types';
import { Card, Stat } from './charts';
import HabitEditor, { HabitList } from './HabitEditor';
import { PageFrame } from './PageFrame';
import Insights from './RhythmInsights';
import { Tour } from './Tour';
import { restoreDay, toggleDone, toggleRest, useHabitData } from './rhythmData';
import { Choices, Count, Progress } from './ui';

// Weekly Rhythm: the register of The Compound Effect. A table of habits by day on a large
// screen, one card per habit on a phone, and the insights and habit list beside them.

/** How far ahead the register may be looked at: goals can be planned, days not ticked. */
const WEEKS_AHEAD = 4;

export type Editing = { data?: HabitData; preset?: { name: string; category: HabitCategory; target: number } } | null;

export default function Rhythm({ view, date }: { view: RhythmView; date?: string }) {
  const data = useHabitData();
  const [editing, setEditing] = useState<Editing>(null);
  const show = (v: RhythmView) => go({ rhythm: v, date: v === view ? date : undefined }, { replace: true });

  return (
    <PageFrame wide>
      <div className="wrap pb-10 lg:max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-3">
          <div>
            <h1 className="text-2xl font-medium leading-snug">Weekly Rhythm</h1>
            <p className="text-[15px] text-muted">Small things, done again and again, add up.</p>
          </div>
          {data.length > 0 && (
            <button className="btn-soft !min-h-[40px] !px-3.5" data-tour="rhythm-add" onClick={() => setEditing({})}><Plus size={18} aria-hidden />Add habit</button>
          )}
        </div>
        <div className="max-w-md pb-4" data-tour="rhythm-tabs">
          <Choices label="Weekly Rhythm view" value={view} onChange={show}
            options={[{ value: 'week', label: 'Week' }, { value: 'insights', label: 'Insights' }, { value: 'habits', label: 'Habits' }]} />
        </div>

        {data.length === 0 ? <Welcome onAdd={p => setEditing({ preset: p })} />
          : view === 'week' ? <WeekView data={data} date={date} onEdit={d => setEditing({ data: d })} />
          : view === 'insights' ? <Insights data={data} date={date} />
          : <HabitList data={data} onEdit={d => setEditing({ data: d })} />}
      </div>
      {editing && <HabitEditor key={editing.data?.habit.id ?? 'new'} data={editing.data} preset={editing.preset} onClose={() => setEditing(null)} />}
      <Tour id="rhythm" />
    </PageFrame>
  );
}

/** For someone with no habits yet: what this is for, and a quick way in. */
function Welcome({ onAdd }: { onAdd: (preset?: NonNullable<Editing>['preset']) => void }) {
  return (
    <Card label="Start your weekly rhythm">
      <div className="flex flex-col items-start gap-3 py-2">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-good-soft text-good"><CalendarCheck size={22} aria-hidden /></span>
        <h2 className="text-lg font-medium">Build your weekly rhythm</h2>
        <p className="max-w-prose text-[15px] leading-relaxed text-muted">
          Small, steady actions repeated over time make the big difference: the compound effect. Pick a few habits, set how many
          times a week you mean to do each, and tick the days you do. Each week shows your goal, what you achieved and the difference,
          and the months show which habits are holding and which need a lighter goal.
        </p>
        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Suggestions">
          {SUGGESTIONS.map(s => (
            <button key={s.name} className="chip" onClick={() => onAdd(s)}>{s.name} · {goalText(s.target, 0).replace(' a week', '')}</button>
          ))}
        </div>
        <button className="btn-main mt-1" data-tour="rhythm-add" onClick={() => onAdd()}><Plus size={18} aria-hidden />Add a habit</button>
      </div>
    </Card>
  );
}

// ─── The week ───────────────────────────────────────────────────────────────

const range = (week: string) => {
  const end = addDays(week, 6);
  return week.slice(5, 7) === end.slice(5, 7) ? `${Number(week.slice(8))} – ${dayMonth(end)}` : `${dayMonth(week)} – ${dayMonth(end)}`;
};
function weekName(week: string, now: string): string {
  const n = Math.round((Date.parse(week) - Date.parse(weekOf(now))) / (7 * 86_400_000));
  return n === 0 ? 'This week' : n === -1 ? 'Last week' : n === 1 ? 'Next week' : n < 0 ? `${-n} weeks ago` : `In ${n} weeks`;
}

function WeekView({ data, date, onEdit }: { data: HabitData[]; date?: string; onEdit: (d: HabitData) => void }) {
  const now = today();
  const thisWeek = weekOf(now);
  const week = weekOf(date ?? now);
  const results = useMemo(() => data.map(d => ({ d, r: weekResult(d, week, now) })), [data, week, now]);
  const shown = results.filter(x => shownIn(x.r));
  const paused = week >= thisWeek ? results.filter(x => !shownIn(x.r) && statusOn(x.d.states, now) === 'paused') : [];
  const t = totals(shown.map(x => x.r));
  const first = data.reduce((m, d) => (d.habit.startDate < m ? d.habit.startDate : m), now);
  const min = weekOf(first) < thisWeek ? weekOf(first) : thisWeek;
  const max = addDays(thisWeek, 7 * WEEKS_AHEAD);
  const open = (w: string) => go({ rhythm: 'week', date: w === thisWeek ? undefined : w }, { replace: true });
  const finished = addDays(week, 6) < now;
  const locked = weekDays(week).some(d => d < firstOpenDay() && d >= first);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2" data-tour="rhythm-week">
        <div className="-ml-3 flex items-center">
          <button className="icon-btn" aria-label="Previous week" disabled={week <= min} onClick={() => open(addDays(week, -7))}><ChevronLeft size={20} /></button>
          <h2 className="min-w-[9.5rem] text-center leading-tight" aria-live="polite">
            <span className="block font-medium">{range(week)}</span>
            <span className="block text-[13px] text-muted">{weekName(week, now)}</span>
          </h2>
          <button className="icon-btn" aria-label="Next week" disabled={week >= max} onClick={() => open(addDays(week, 7))}><ChevronRight size={20} /></button>
        </div>
        {week !== thisWeek && <button className="chip" onClick={() => open(thisWeek)}>Back to this week</button>}
      </div>

      <div data-tour="rhythm-overview"><Card label="Week overview">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
          <Stat value={t.rate === null ? '–' : `${Math.round(t.rate * 100)}%`} label={finished ? 'of goals completed' : 'of goals so far'} />
          <Stat value={String(shown.length)} label={shown.length === 1 ? 'active habit' : 'active habits'} />
          <Stat value={`${t.met} of ${t.entries}`} label="goals reached" />
          <Stat value={String(t.remaining)} label={finished ? 'short of goals' : 'still to do'} />
        </dl>
        <div className="mt-3"><Progress rate={t.rate} label="Week's goals completed" /></div>
      </Card></div>

      {shown.length === 0 ? (
        <p className="py-6 text-muted">{week < thisWeek ? 'No habits were running this week.' : 'No habits are running this week.'}</p>
      ) : (
        <>
          <Register rows={shown} week={week} now={now} total={t} onEdit={onEdit} />
          <ul className="space-y-3 md:hidden" data-tour="rhythm-days">
            {shown.map(({ d, r }, i) => <HabitCard key={d.habit.id} d={d} r={r} now={now} index={i} onEdit={() => onEdit(d)} />)}
          </ul>
          <Legend locked={locked} />
        </>
      )}
      {paused.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
          <Pause size={15} aria-hidden />Paused: {paused.map(x => x.d.habit.name).join(', ')}
          <button className="min-h-[44px] px-1 font-medium text-good" onClick={() => go({ rhythm: 'habits' }, { replace: true })}>Manage</button>
        </p>
      )}
    </div>
  );
}

const weekDays = (week: string) => Array.from({ length: 7 }, (_, i) => addDays(week, i));

/** achieved − goal: a plus is good, zero is the goal met, a minus only counts once the week is over. */
function Net({ r, className = '' }: { r: WeekResult; className?: string }) {
  if (r.goal <= 0 && !r.achieved) return <span className={`text-muted ${className}`}>–</span>;
  const tone = r.net >= 0 ? 'text-good' : r.finished ? 'text-bad' : 'text-muted';
  const words = r.net > 0 ? `${r.net} over the goal` : r.net === 0 ? 'goal met' : `${-r.net} under the goal`;
  return (
    <span className={`font-medium tabular-nums ${tone} ${className}`}>
      <span aria-hidden>{r.net > 0 ? `+${r.net}` : r.net === 0 ? '0' : `−${-r.net}`}</span>
      <span className="sr-only">Net {words}</span>
    </span>
  );
}

// ─── A day ──────────────────────────────────────────────────────────────────

/** Written out in full, so the stylesheet keeps every one of them. */
const LOOK: Record<DayState, string> = {
  done: 'hd-done', rest: 'hd-rest', missed: 'hd-missed', empty: 'hd-empty', open: 'hd-open', future: 'hd-future',
  off: 'hd-off', inactive: 'hd-inactive', before: 'hd-before',
};

const SAY: Record<DayState, string> = {
  done: 'done', rest: 'rest day', missed: 'missed', empty: 'not done', open: 'not done yet', future: 'still to come',
  off: 'not one of its days', inactive: 'paused', before: 'before it began',
};

/**
 * Tap: done or not. Hold, or right-click, for a rest day, which never counts against the goal.
 * Days from the past week can be changed, like everywhere else in the app.
 */
function DayButton({ d, r, cell, now, big }: { d: HabitData; r: WeekResult; cell: DayCell; now: string; big?: boolean }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const { habit } = d;
  const { date, state } = cell;
  const editable = date <= now && date >= firstOpenDay() && state !== 'before' && state !== 'inactive' && !cell.auto;
  const auto = cell.auto && habit.link;

  const rest = () => {
    held.current = true;
    clearTimeout(timer.current);
    const was = d.logs.get(date);
    if (toggleRest(habit, date)) {
      navigator.vibrate?.(12);
      showToast(`${shortDate(date)}: rest day. It won’t count against the goal`, () => restoreDay(habit, date, was));
    }
  };
  const tap = () => {
    if (held.current) { held.current = false; return; }
    if (auto) { showToast(`Done in ${LINKS[auto].label}, so it counts on its own`); return; }
    const done = toggleDone(habit, date);
    if (done && r.goal > 0 && r.achieved + 1 === r.goal) showToast(`${habit.name}: goal reached this week`);
  };

  const look = cell.auto ? 'hd-auto' : LOOK[state];
  const size = big ? 'h-10 w-10 text-[13px]' : 'h-9 w-9';
  return (
    <button
      type="button"
      className={`hd ${look} ${size} ${date === now && state !== 'done' ? 'font-semibold' : ''}`}
      disabled={!editable && !auto}
      aria-pressed={editable ? state === 'done' : undefined}
      aria-label={`${habit.name}, ${shortDate(date)}: ${cell.auto ? `done in ${LINKS[habit.link!].label}` : SAY[state]}`}
      aria-keyshortcuts={editable ? 'R' : undefined}
      onPointerDown={e => {
        held.current = false;
        if (e.button === 0 && editable) timer.current = setTimeout(rest, 500);
      }}
      onPointerUp={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onPointerCancel={() => clearTimeout(timer.current)}
      onContextMenu={e => { e.preventDefault(); if (editable && !held.current) rest(); }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') held.current = false;
        else if (editable && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); rest(); held.current = false; }
      }}
      onClick={tap}
    >
      {state === 'done' ? <Check size={big ? 18 : 16} strokeWidth={3} className="pop" aria-hidden />
        : state === 'rest' ? <Minus size={16} strokeWidth={2.5} aria-hidden />
        : state === 'inactive' ? <Pause size={12} aria-hidden />
        : state === 'off' ? <span aria-hidden className="h-1 w-1 rounded-full bg-current" />
        : state === 'before' ? null
        : big ? <span aria-hidden>{Number(date.slice(8))}</span> : null}
    </button>
  );
}

// ─── Large screens: the register ────────────────────────────────────────────

function Register({ rows, week, now, total, onEdit }: {
  rows: { d: HabitData; r: WeekResult }[]; week: string; now: string; total: ReturnType<typeof totals>; onEdit: (d: HabitData) => void;
}) {
  const days = weekDays(week);
  const col = (date: string) => (date === now ? 'hd-today' : '');
  return (
    <section aria-label="Weekly register" data-tour="rhythm-days" className="card hidden overflow-hidden md:block">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">Habits by day for {range(week)}: goal, achieved and net</caption>
        <colgroup>
          <col />
          {days.map(d => <col key={d} className="w-[3.25rem] lg:w-[3.75rem]" />)}
          <col className="w-[4rem]" /><col className="w-[5.25rem]" /><col className="w-[4rem]" />
        </colgroup>
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            <th scope="col" className="py-2.5 pl-4 font-medium">Habit</th>
            {days.map((d, i) => (
              <th key={d} scope="col" className={`py-2.5 text-center font-medium ${col(d)} ${d === now ? 'text-ink' : ''}`}>
                <span className="block">{DAY_NAMES[i]}</span>
                <span className="block text-[12px] font-normal tabular-nums">{Number(d.slice(8))}</span>
              </th>
            ))}
            <th scope="col" className="py-2.5 text-center font-medium">Goal</th>
            <th scope="col" className="py-2.5 text-center font-medium">Achieved</th>
            <th scope="col" className="py-2.5 pr-4 text-center font-medium">Net</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ d, r }, i) => (
            <tr key={d.habit.id} className="rise border-b border-line last:border-0" style={{ '--i': i } as React.CSSProperties}>
              <th scope="row" className="py-1.5 pl-2 font-normal">
                <button onClick={() => onEdit(d)} className="flex min-h-[44px] w-full min-w-0 flex-col justify-center rounded-lg px-2 text-left hover:bg-raised">
                  <span className="flex items-center gap-1.5 leading-snug">
                    <span className="truncate">{d.habit.name}</span>
                    {d.habit.link && <Link2 size={14} className="shrink-0 text-muted" aria-label={`Counted from ${LINKS[d.habit.link].label}`} />}
                  </span>
                  <span className="truncate text-[13px] leading-snug text-muted">{categoryName(d.habit.category)} · {goalText(r.target, r.weekdays)}</span>
                </button>
              </th>
              {r.days.map(c => (
                <td key={c.date} className={`text-center ${col(c.date)}`}><DayButton d={d} r={r} cell={c} now={now} /></td>
              ))}
              <td className="text-center tabular-nums">{r.goal}</td>
              <td className="text-center tabular-nums">
                {r.achieved}
                {r.rate !== null && <span className="block text-[12px] text-muted">{percent(r.rate)}</span>}
              </td>
              <td className="pr-4 text-center"><Net r={r} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line bg-raised text-[15px]">
            <th scope="row" colSpan={8} className="py-3 pr-3 text-right text-[13px] font-medium uppercase tracking-wide text-muted">Total</th>
            <td className="text-center font-medium tabular-nums">{total.goal}</td>
            <td className="text-center font-medium tabular-nums">{total.achieved}</td>
            <td className="pr-4 text-center">
              <Net r={{ goal: total.goal, achieved: total.achieved, net: total.achieved - total.goal, finished: addDays(week, 6) < now } as WeekResult} />
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

// ─── Phones: a card per habit ───────────────────────────────────────────────

function HabitCard({ d, r, now, index, onEdit }: { d: HabitData; r: WeekResult; now: string; index: number; onEdit: () => void }) {
  return (
    <li className="card rise p-3.5" style={{ '--i': index } as React.CSSProperties}>
      <div className="flex items-start gap-3">
        <button onClick={onEdit} className="-m-1 min-w-0 flex-1 rounded-lg p-1 text-left" aria-label={`Edit ${d.habit.name}`}>
          <span className="flex items-center gap-1.5 font-medium leading-snug">
            <span className="min-w-0">{d.habit.name}</span>
            {d.habit.link && <Link2 size={14} className="shrink-0 text-muted" aria-hidden />}
          </span>
          <span className="block text-[13px] leading-snug text-muted">{categoryName(d.habit.category)} · {goalText(r.target, r.weekdays)}</span>
        </button>
        <p className="shrink-0 text-right leading-tight tabular-nums">
          <span className="text-lg font-medium"><Count value={r.achieved} format={String} /></span>
          <span className="text-sm text-muted"> / {r.goal}</span>
          <span className="block text-[13px]"><Net r={r} /></span>
        </p>
      </div>
      <div className="mt-2.5"><Progress rate={r.rate} label={`${d.habit.name}: share of this week's goal`} /></div>
      <div className="mt-3 grid grid-cols-7 justify-items-center gap-1">
        {r.days.map(c => (
          <div key={c.date} className="flex flex-col items-center gap-1">
            <span aria-hidden className={`text-[11px] leading-none ${c.date === now ? 'font-semibold text-ink' : 'text-muted'}`}>{dayLetter(c.date)}</span>
            <DayButton d={d} r={r} cell={c} now={now} big />
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-[13px] text-muted">{weekNote(r, now)}</p>
    </li>
  );
}

function Legend({ locked }: { locked: boolean }) {
  const items: [string, React.ReactNode, string][] = [
    ['hd-done', <Check key="c" size={11} strokeWidth={3} />, 'Done'],
    ['hd-auto', <Check key="a" size={11} strokeWidth={3} />, 'Done in another section'],
    ['hd-rest', <Minus key="r" size={11} strokeWidth={2.5} />, 'Rest day'],
    ['hd-missed', null, 'Missed'],
    ['hd-off', <span key="o" className="h-1 w-1 rounded-full bg-current" />, 'Not one of its days'],
  ];
  return (
    <div className="space-y-1.5 pt-1 text-[13px] text-muted">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Legend">
        {items.map(([look, mark, label]) => (
          <li key={label} className="flex items-center gap-1.5"><span aria-hidden className={`hd ${look} h-4 w-4`}>{mark}</span>{label}</li>
        ))}
      </ul>
      <p>Tap a day to tick it. Hold it, or right-click, for a rest day: it never counts against the goal.{locked && ' Days more than a week ago can be looked at, not changed.'}</p>
    </div>
  );
}
