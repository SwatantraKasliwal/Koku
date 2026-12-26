'use client';

import { useMemo, useState } from 'react';
import { monthFigures } from '@/lib/analysis';
import {
  addMonths, dayMonth, daysBetween, daysOfMonth, firstOpenDay, longDate, monthName, monthShort, monthStart, shortDate, today,
} from '@/lib/dates';
import { dayId, TITLE, useCalorieDays, WEIGHT_ID, type CalorieDay } from '@/lib/notes';
import { go } from '@/lib/route';
import { insert, useRows } from '@/lib/store';
import { adherence } from '@/lib/supplements';
import { showToast } from '@/lib/ui';
import { Bar, FinerBars } from './CaloriePage';
import { useConsistency } from './Consistency';
import { Bars, Calendar, Card, MonthNav, Stat, Trend, type Cell } from './charts';
import { PageFrame } from './PageFrame';
import { NumberField } from './ui';

const n = (v: number) => v.toLocaleString('en-IN');
const kcal = (v: number) => `${n(v)} kcal`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export default function CalorieAnalysis({ date }: { date: string }) {
  const days = useCalorieDays();
  const now = today();
  const [month, setMonth] = useState(monthStart(date));
  const [picked, setPicked] = useState<string | null>(date);
  const { run, marks } = useConsistency('calorie');
  const fasts = useMemo(() => new Set([...marks].filter(([, a]) => a === 'none').map(([d]) => d)), [marks]);
  const f = useMemo(() => monthFigures(days, month, now, fasts), [days, month, now, fasts]);
  const first = useMemo(() => [...days.values()].reduce((a, d) => (d.date < a ? d.date : a), now), [days, now]);

  const cells = useMemo(() => {
    const out = new Map<string, Cell>();
    for (const d of f.days) {
      if (d.verdict === 'over') out.set(d.date, { tone: 'over', text: n(d.cal), label: `${kcal(d.cal)}, ${n(d.cal - d.target)} over target` });
      if (d.verdict === 'within') out.set(d.date, { tone: 'within', text: n(d.cal), label: `${kcal(d.cal)}, within target` });
      if (d.verdict === 'fast') out.set(d.date, { tone: 'plain', text: 'fast', label: 'fasted' });
      if (d.verdict === 'missed') out.set(d.date, { tone: 'missed', text: '', label: 'nothing logged' });
    }
    return out;
  }, [f]);

  const recent = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(month, i - 5);
    const x = monthFigures(days, m, now);
    return { month: m, average: x.average.cal, over: x.over, logged: x.logged, target: x.averageTarget?.cal ?? 0 };
  }), [days, month, now]);

  const showMonth = (m: string) => { setMonth(m); setPicked(m === monthStart(now) ? now : null); };
  const target = f.averageTarget?.cal;
  const elapsed = f.logged + f.missed;

  return (
    <PageFrame>
      <div className="wrap space-y-3 pb-10">
        <div>
          <h1 className="text-2xl font-medium leading-snug">{TITLE.calorie()}</h1>
          <MonthNav month={month} min={monthStart(first)} onChange={showMonth} />
        </div>

        <Card label="Month at a glance">
          <p className="text-lg font-medium leading-snug">
            {f.logged === 0 ? 'Nothing logged this month.'
              : f.over === 0 ? `Within target on all ${plural(f.logged, 'day')} logged.`
              : `Over target on ${f.over} of ${plural(f.logged, 'day')} logged${f.overBy ? `, by ${kcal(f.overBy)} on average` : ''}.`}
          </p>
          {f.logged > 0 && (
            <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-6">
              <Stat value={String(f.over)} label="days over" tone={f.over ? 'over' : undefined} />
              <Stat value={String(f.within)} label="days within" />
              <Stat value={String(f.missed)} label="days not logged" />
              <Stat value={n(f.average.cal)} label="kcal average" />
              <Stat value={String(run.current)} label="days in a row now" />
              <Stat value={String(run.best)} label="longest run" />
            </dl>
          )}
        </Card>

        <Card label="Calendar">
          <Calendar month={month} cells={cells} selected={picked} onSelect={setPicked} />
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {([['day-within', 'Within target'], ['day-over', 'Over target'], ...(f.fasted ? [['bg-raised', 'Fasted'] as const] : []), ['border border-dashed border-muted', 'Not logged']] as const).map(([c, label]) => (
              <li key={label} className="flex items-center gap-1.5"><span aria-hidden className={`h-3 w-3 rounded ${c}`} />{label}</li>
            ))}
          </ul>
          {picked && monthStart(picked) === month && <PickedDay date={picked} day={days.get(picked)} fasted={fasts.has(picked)} />}
        </Card>

        {f.logged > 0 && (
          <Card label="Daily calories">
            <Bars
              title="Calories each day" target={target} format={n} selected={picked} onSelect={k => { if (k <= now) setPicked(k); }}
              summary={`Calories each day of ${monthName(month)}. Over target on ${f.over} of ${f.logged} days logged. The calendar lists every figure.`}
              items={f.days.map((d, i) => ({
                key: d.date, value: d.cal, over: d.verdict === 'over', tick: i % 5 === 0 && i < 28 ? String(i + 1) : undefined,
                detail: `${shortDate(d.date)}: ${d.cal ? kcal(d.cal) : 'nothing logged'}`,
              }))}
            />
          </Card>
        )}

        {f.logged > 0 && f.averageTarget && (
          <Card label="Average day">
            <h2 className="mb-2 text-sm font-medium">Average day logged</h2>
            <Bar label="Calories" value={f.average.cal} target={f.averageTarget.cal} unit=" kcal" />
            <div className="mt-2 grid grid-cols-3 gap-3 sm:gap-5">
              <Bar label="Protein" value={f.average.protein} target={f.averageTarget.protein} unit=" g" stacked />
              <Bar label="Carbs" value={f.average.carbs} target={f.averageTarget.carbs} unit=" g" stacked />
              <Bar label="Fat" value={f.average.fat} target={f.averageTarget.fat} unit=" g" stacked />
            </div>
            <FinerBars total={f.finer} targets={f.averageTarget} />
            <p className="mt-3 text-[13px] text-muted">
              Logged {f.logged} of {plural(elapsed, 'day')}.{f.highest && ` Highest: ${kcal(f.highest.cal)} on ${dayMonth(f.highest.date)}.`}
            </p>
          </Card>
        )}

        {recent.filter(r => r.logged).length > 1 && (
          <Card label="Six months">
            <Bars
              title="Average day, by month" target={recent[5].target || target} format={n} selected={month} onSelect={m => { if (m >= monthStart(first)) showMonth(m); }}
              summary={recent.filter(r => r.logged).map(r => `${monthName(r.month)}: ${kcal(r.average)} a day, over target on ${r.over} of ${r.logged} days`).join('. ')}
              items={recent.map(r => ({
                key: r.month, value: r.average, over: r.target > 0 && r.average > r.target, tick: monthShort(r.month),
                detail: r.logged ? `${monthShort(r.month)}: ${kcal(r.average)}, ${r.over} of ${r.logged} days over` : `${monthShort(r.month)}: nothing logged`,
              }))}
            />
          </Card>
        )}

        <SupplementsTaken month={month} />
        <Weight />
      </div>
    </PageFrame>
  );
}

function PickedDay({ date, day, fasted }: { date: string; day?: CalorieDay; fasted: boolean }) {
  const supplements = useRows('supplements');
  const open = date >= firstOpenDay() && date <= today();
  const t = day?.total;
  const diff = t && day.targets ? t.cal - day.targets.cal : 0;
  return (
    <div className="mt-4 border-t border-line pt-3" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-medium">{longDate(date)}</h3>
        {t && t.cal > 0 && <p className="tabular-nums">{kcal(t.cal)}{day.targets && <span className={diff > 0 ? 'text-bad' : 'text-muted'}> · {n(Math.abs(diff))} {diff > 0 ? 'over' : 'under'}</span>}</p>}
      </div>
      {t && t.cal > 0 && <p className="text-sm tabular-nums text-muted">Protein {t.protein} g · Carbs {t.carbs} g · Fat {t.fat} g ({t.sat} saturated, {t.unsat} unsaturated{t.unsplit > 0 && `, ${t.unsplit} not known`}) · Fibre {t.fibre} g</p>}
      {day && (day.foods.length > 0 || day.taken.length > 0) ? (
        <ul className="mt-2">
          {day.foods.map(f => (
            <li key={f.id} className="flex justify-between gap-3 py-1 text-[15px]">
              <span className="min-w-0">{f.text}</span><span className="shrink-0 tabular-nums text-muted">{f.calories === null ? 'not counted' : Math.round(f.calories)}</span>
            </li>
          ))}
          {day.taken.map(l => (
            <li key={l.id} className="flex justify-between gap-3 py-1 text-[15px]">
              <span className="min-w-0">{supplements.find(s => s.id === l.supplementId)?.name ?? 'Supplement'} {l.dose}</span>
              <span className="shrink-0 tabular-nums text-muted">{l.nutrition ? Math.round(l.nutrition.cal) : 'taken'}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-muted">{fasted ? 'Fasted.' : 'Nothing logged.'}</p>}
      {open && <button className="btn-soft mt-3 w-full !bg-raised" onClick={() => go({ open: 'calorie', date })}>Open this day</button>}
    </div>
  );
}

function SupplementsTaken({ month }: { month: string }) {
  const all = useRows('supplements');
  const logs = useRows('supplement_logs');
  const list = useMemo(() => adherence(all, logs, daysOfMonth(month).filter(d => d <= today())), [all, logs, month]);
  if (!list.length) return null;
  return (
    <Card label="Supplements taken">
      <h2 className="mb-2 text-sm font-medium">Supplements taken</h2>
      <ul className="space-y-2">
        {list.map((a, i) => (
          <li key={i}>
            <div className="flex justify-between gap-3 text-[15px]"><span className="min-w-0">{a.name}</span><span className="shrink-0 tabular-nums text-muted">{a.taken} of {plural(a.due, 'day')}</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-within" style={{ width: `${(a.taken / a.due) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Weight() {
  const logs = useRows('weight_logs');
  const points = useMemo(() => [...logs].sort((a, b) => a.date.localeCompare(b.date)), [logs]);
  const [kg, setKg] = useState(NaN);
  const year = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
  const label = (iso: string) => year.format(new Date(`${iso}T12:00:00`));
  const last = points[points.length - 1];
  return (
    <Card label="Weight">
      {last ? (
        <Trend
          title="Weight, all time" format={v => String(Math.round(v * 10) / 10)} from={label(points[0].date)} to={label(last.date)}
          summary={`Weight from ${points[0].weightKg} kg on ${label(points[0].date)} to ${last.weightKg} kg on ${label(last.date)}.`}
          points={points.map(p => ({ key: p.id, x: daysBetween(points[0].date, p.date), y: p.weightKg, detail: `${label(p.date)}: ${p.weightKg} kg` }))}
        />
      ) : <h2 className="text-sm font-medium">Weight</h2>}
      <form className="mt-4 flex gap-2" onSubmit={e => {
        e.preventDefault();
        if (!(kg >= 20 && kg <= 500)) { showToast('Enter a weight between 20 and 500 kg'); return; }
        insert('weight_logs', { date: today(), weightKg: kg }, dayId(WEIGHT_ID, today()));
        setKg(NaN);
        (document.activeElement as HTMLElement | null)?.blur();
      }}>
        <NumberField value={kg} onChange={setKg} placeholder="Today’s weight (kg)" aria-label="Today’s weight in kg" />
        <button className="btn-main shrink-0">Save</button>
      </form>
    </Card>
  );
}
