'use client';

import { useMemo, useState } from 'react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { addDays, dayMonth, monthName, monthShort, monthStart, today } from '@/lib/dates';
import {
  categoryName, goalFor, goalText, habitHistory, monthReport, percent, weekOf,
  type HabitData, type MonthReport, type Trend,
} from '@/lib/habits';
import type { HabitStatus } from '@/lib/types';
import { Bars, Card, MonthNav, Stat } from './charts';
import { Select } from './Pickers';
import { Progress } from './ui';

// How the habits held up over a month: the rate, the weeks against each other, which habits
// hold best, what began and what stopped, and any one habit over its whole life.

const pct = (n: number) => `${n}%`;
const range = (week: string) => `${dayMonth(week)} – ${dayMonth(addDays(week, 6))}`;
const STATUS: Record<HabitStatus, string> = { active: 'Active', paused: 'Paused', archived: 'Archived' };

function StatusPill({ status }: { status: HabitStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${status === 'active' ? 'bg-good-soft text-good' : 'bg-raised text-muted'}`}>{STATUS[status]}</span>;
}

const TREND: Record<Trend, { icon: React.ElementType; text: string }> = {
  up: { icon: TrendingUp, text: 'Rising: the later weeks were more consistent than the first.' },
  down: { icon: TrendingDown, text: 'Slipping a little. A lighter goal, or rest days planned ahead, can make the next weeks easier to keep.' },
  steady: { icon: Minus, text: 'Steady from week to week.' },
};

export default function Insights({ data, date }: { data: HabitData[]; date?: string }) {
  const now = today();
  const [month, setMonth] = useState(monthStart(date && date <= now ? date : now));
  const report = useMemo(() => monthReport(data, month, now), [data, month, now]);
  const first = monthStart(data.reduce((m, d) => (d.habit.startDate < m ? d.habit.startDate : m), now));

  return (
    <div className="space-y-3">
      <MonthNav month={month} min={first} onChange={setMonth} />
      <Overview report={report} month={month} />
      {report.weeks.length > 0 && <WeekChart report={report} month={month} />}
      {report.ranking.length > 0 && <Ranking report={report} />}
      {report.introduced.length > 0 && (
        <Card label="New habits">
          <h2 className="text-sm text-muted">New this month</h2>
          <ul className="mt-1 divide-y divide-[var(--line)]">
            {report.introduced.map(({ habit, status, rate }) => (
              <li key={habit.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug">{habit.name}</span>
                  <span className="block text-[13px] leading-snug text-muted">{categoryName(habit.category)} · began {dayMonth(habit.startDate)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block tabular-nums">{percent(rate)}</span>
                  <span className="block text-[13px] text-muted">since then</span>
                </span>
                <StatusPill status={status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {report.stopped.length > 0 && (
        <Card label="Paused or archived">
          <h2 className="text-sm text-muted">Paused or archived this month</h2>
          <ul className="mt-1 divide-y divide-[var(--line)]">
            {report.stopped.map(s => (
              <li key={s.habit.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug">{s.habit.name}</span>
                  <span className="block text-[13px] leading-snug text-muted">
                    Began {dayMonth(s.habit.startDate)} · kept {s.days} {s.days === 1 ? 'day' : 'days'} · last active {dayMonth(s.lastActive)}
                  </span>
                </span>
                <span className="shrink-0 text-right text-[13px] text-muted">
                  {s.status === 'paused' ? 'Paused' : 'Archived'} {dayMonth(s.date)}
                  {s.now === 'active' && <span className="block text-good">Back on now</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <HabitDetail data={data} preferred={report.ranking[0]?.habit.id} />
    </div>
  );
}

function Overview({ report: r, month }: { report: MonthReport; month: string }) {
  const counted = r.partial ? 'this week so far' : r.counted.length ? `${r.counted.length} finished ${r.counted.length === 1 ? 'week' : 'weeks'}` : 'no weeks yet';
  return (
    <Card label="Month overview">
      <h2 className="text-sm text-muted">{monthName(month)} · {counted}</h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
        <Stat value={percent(r.overall.rate)} label="completion rate" />
        <Stat value={String(r.habits)} label={r.habits === 1 ? 'active habit' : 'active habits'} />
        <Stat value={String(r.overall.achieved)} label="times done" />
        <Stat value={String(r.overall.remaining)} label="short of the goals" />
        <Stat value={String(r.introduced.length)} label={r.introduced.length === 1 ? 'habit begun' : 'habits begun'} />
        <Stat value={String(r.stopped.length)} label="paused or archived" />
      </dl>
      {r.overall.goal > 0 && <div className="mt-3"><Progress rate={r.overall.rate} label="Month's goals completed" /></div>}
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        Each week counts what was done up to its goal, out of its goals. Doing more than a goal shows on that habit, and never makes up for
        another. Rest days, paused days and days before a habit began ask nothing. A week counts in the month its Thursday falls in.
      </p>
    </Card>
  );
}

function WeekChart({ report: r, month }: { report: MonthReport; month: string }) {
  const t = r.trend && TREND[r.trend];
  return (
    <Card label="Weeks compared">
      <Bars
        title="Each week's goals completed" format={pct} target={100}
        summary={r.weeks.map((w, i) => `Week ${i + 1}, ${range(w.week)}: ${percent(w.rate)}${w.finished ? '' : ' so far'}`).join('. ')}
        items={r.weeks.map((w, i) => ({
          key: w.week, value: Math.round((w.rate ?? 0) * 100), tick: `W${i + 1}`,
          detail: `${range(w.week)}: ${percent(w.rate)}${w.goal ? ` · ${w.capped} of ${w.goal}` : ''}${w.finished ? '' : ' so far'}`,
        }))}
      />
      <p className="mt-3 flex items-start gap-2 text-[13px] text-muted">
        {t ? <><t.icon size={16} className="mt-px shrink-0" aria-hidden />{t.text}</>
          : `The trend shows once two weeks of ${monthName(month)} are finished.`}
      </p>
    </Card>
  );
}

function Ranking({ report: r }: { report: MonthReport }) {
  return (
    <Card label="Most consistent">
      <h2 className="text-sm text-muted">Most consistent habits{r.partial ? ', so far' : ''}</h2>
      <ol className="mt-1">
        {r.ranking.map((x, i) => (
          <li key={x.habit.id} className="rise flex items-center gap-3 py-2" style={{ '--i': i } as React.CSSProperties}>
            <span className="w-5 shrink-0 text-center text-sm tabular-nums text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 leading-snug">{x.habit.name}</span>
                <span className="shrink-0 font-medium tabular-nums">{percent(x.rate)}</span>
              </span>
              <span className="mt-1 block"><Progress rate={x.rate} label={`${x.habit.name}: consistency`} /></span>
              <span className="mt-1 block text-[13px] tabular-nums text-muted">
                {x.capped} of {x.goal} asked{x.achieved > x.capped ? ` · ${x.achieved - x.capped} extra` : ''}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** One habit over its whole life: weeks, months, goal changes. */
function HabitDetail({ data, preferred }: { data: HabitData[]; preferred?: string }) {
  const now = today();
  const [picked, setPicked] = useState<string | null>(null);
  const id = picked && data.some(d => d.habit.id === picked) ? picked : preferred ?? data[0]?.habit.id;
  const d = data.find(x => x.habit.id === id);
  const h = useMemo(() => (d ? habitHistory(d, now) : null), [d, now]);
  if (!d || !h) return null;
  const goal = goalFor(d.goals, weekOf(now)) ?? d.goals.at(-1);
  const weeks = h.weeks.filter(w => w.goal > 0).slice(-12);
  const months = h.months.slice(-6);

  return (
    <Card label="One habit">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm text-muted">One habit over time</h2>
        <Select className="!w-56 max-w-full" label="Habit" value={d.habit.id} onChange={setPicked}
          options={data.map(x => ({ value: x.habit.id, label: x.habit.name }))} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        <Stat value={String(h.done)} label="times done in all" />
        <Stat value={percent(h.overall.rate)} label="consistency" />
        <Stat value={String(h.activeDays)} label={h.activeDays === 1 ? 'day active' : 'days active'} />
        <Stat value={goal ? goalText(goal.target, goal.weekdays).replace(' times a week', '× a week') : '–'} label={`goal now · ${STATUS[h.status].toLowerCase()}`} />
      </dl>
      {weeks.length > 0 && (
        <div className="mt-5">
          <Bars title="Weekly" format={pct} target={100}
            summary={weeks.map(w => `${range(w.week)}: ${w.achieved} of ${w.goal}`).join('. ')}
            items={weeks.map(w => ({
              key: w.week, value: Math.round((w.rate ?? 0) * 100), tick: dayMonth(w.week).split(' ')[0],
              detail: `${range(w.week)}: ${w.achieved} of ${w.goal}${w.finished ? '' : ' so far'}`,
            }))} />
        </div>
      )}
      {months.length > 1 && (
        <div className="mt-5">
          <Bars title="Monthly" format={pct} target={100}
            summary={months.map(m => `${monthName(m.month)}: ${percent(m.totals.rate)}`).join('. ')}
            items={months.map(m => ({ key: m.month, value: Math.round((m.totals.rate ?? 0) * 100), tick: monthShort(m.month), detail: `${monthName(m.month)}: ${percent(m.totals.rate)}` }))} />
        </div>
      )}
      <div className="mt-5 border-t border-line pt-3">
        <h3 className="text-sm text-muted">Goal over time</h3>
        <ul className="mt-1 space-y-1">
          {d.goals.map(g => (
            <li key={g.id} className="flex justify-between gap-3 text-[15px]">
              <span>{goalText(g.target, g.weekdays)}</span>
              <span className="shrink-0 text-muted">from week of {dayMonth(g.weekStart)}{g.weekStart.slice(0, 4) !== now.slice(0, 4) ? ` ${g.weekStart.slice(0, 4)}` : ''}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

