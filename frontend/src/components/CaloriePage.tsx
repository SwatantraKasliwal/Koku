'use client';

import { useState } from 'react';
import { Check, HelpCircle, Loader2, Pill, Plus, Utensils } from 'lucide-react';
import { addDays, dayLetter, dayMonth, firstOpenDay, PAST_DAYS, relativeDate, shortDate, today } from '@/lib/dates';
import { amountText, parseLine } from '@/lib/foodLine';
import { dayId, targetsOf, TITLE, useCalorieDays } from '@/lib/notes';
import { finerTargets, sumDay, type DayTotal } from '@/lib/nutrition';
import { go } from '@/lib/route';
import { insert, remove, useRows } from '@/lib/store';
import { onDay } from '@/lib/supplements';
import { showToast } from '@/lib/ui';
import type { FoodEntry, Macros, Supplement, SupplementLog } from '@/lib/types';
import { ConsistencyCard, useConsistency } from './Consistency';
import FoodComposer from './FoodComposer';
import FoodSheet from './FoodSheet';
import { PageFrame, TrackerTitle } from './PageFrame';
import { Tour } from './Tour';
import SupplementEditor from './SupplementEditor';
import { Count, Meter, Progress } from './ui';

const n0 = (n: number | null) => (n === null ? '–' : String(Math.round(n)));

/** Small amounts matter for these: 0.4 g is not 0. */
const n1 = (n: number) => String(n < 10 ? Math.round(n * 10) / 10 : Math.round(n));

export default function CaloriePage({ date }: { date: string }) {
  const days = useCalorieDays();
  const supplements = useRows('supplements');
  const profile = useRows('nutrition_profiles')[0];
  const [editing, setEditing] = useState<string | null>(null);
  const day = days.get(date);
  const food = day?.foods ?? [];
  const taken = day?.taken ?? [];
  const edited = food.find(f => f.id === editing);
  const t = day?.targets ?? (profile ? targetsOf(profile) : null);

  return (
    <PageFrame>
      <TrackerTitle title={TITLE.calorie()} when={date === today() ? `Today, ${dayMonth(date)}` : relativeDate(date)}
        onAnalyse={() => go({ open: 'calorie', analysis: true, date })} />
      <DayStrip date={date} days={days} />
      <div className="wrap pb-4"><ConsistencyCard tracker="calorie" date={date} /></div>
      <div key={date} className="paper">
        <Supplements date={date} items={onDay(supplements, taken, date)} taken={taken} />
      </div>
      <section key={`food ${date}`} aria-labelledby="food" className="paper mt-6 flex-1">
        <PartHead id="food" icon={Utensils} title="Food" note={food.length ? `${food.length} ${food.length === 1 ? 'dish' : 'dishes'} · ${sumDay(food).cal.toLocaleString('en-IN')} kcal` : 'Nothing yet'} />

        <FoodComposer date={date} today={food} />
        <ul>
          {food.map((f, i) => <FoodLine key={f.id} entry={f} index={i + 1} onOpen={() => setEditing(f.id)} />).reverse()}
        </ul>
      </section>

      <DaySummary total={day?.total ?? sumDay([])} targets={t} uncounted={food.filter(f => f.status !== 'ok').length} />
      {edited && <FoodSheet key={edited.id} entry={edited} onClose={() => setEditing(null)} />}
      <Tour id="calorie" />
    </PageFrame>
  );
}

function PartHead({ id, icon: Icon, title, note }: { id: string; icon: React.ElementType; title: string; note: string }) {
  return (
    <div className="part">
      <span className="gutter !text-good" aria-hidden><Icon size={18} strokeWidth={2} /></span>
      <h2 id={id} className="flex-1 pl-3 text-lg font-semibold">{title}</h2>
      <span className="pr-3 text-[13px] text-muted tabular-nums">{note}</span>
    </div>
  );
}

/** Today and the seven days before it: every day that can be written on, and no other. */
function DayStrip({ date, days }: { date: string; days: ReturnType<typeof useCalorieDays> }) {
  const first = firstOpenDay();
  const { marks } = useConsistency('calorie');
  return (
    <div role="group" aria-label="Day" data-tour="cal-days" className="wrap grid grid-cols-8 gap-1 pb-4">
      {Array.from({ length: PAST_DAYS + 1 }, (_, i) => addDays(first, i)).map(d => {
        const day = days.get(d);
        const logged = !!day && day.total.cal > 0;
        const fasted = !logged && marks.get(d) === 'none';
        const over = logged && !!day.targets && day.total.cal > day.targets.cal;
        return (
          <button key={d} aria-pressed={d === date} onClick={() => go({ open: 'calorie', date: d === today() ? undefined : d }, { replace: true })}
            aria-label={`${d === today() ? 'Today' : shortDate(d)}${logged ? `, ${day.total.cal} kcal${over ? ', over target' : ''}` : fasted ? ', fasted' : ', nothing logged'}`}
            className={`flex min-h-[3.4rem] flex-col items-center justify-center rounded-xl tabular-nums transition-colors duration-200 ${d === date ? 'bg-ink text-app' : 'border border-line bg-surface'}`}>
            <span className={`text-[11px] leading-tight ${d === date ? '' : 'text-muted'}`}>{dayLetter(d)}</span>
            <span className="text-[15px] font-medium leading-tight">{Number(d.slice(8))}</span>
            <span className={`mt-1 h-1.5 w-1.5 rounded-full ${logged ? (over ? 'bg-over' : 'bg-within') : fasted ? 'border border-current' : ''}`} />
          </button>
        );
      })}
    </div>
  );
}

function FoodLine({ entry: e, index, onOpen }: { entry: FoodEntry; index: number; onOpen: () => void }) {
  const p = parseLine(e.text);
  const name = e.foodName ?? p.name;
  const amount = amountText({ qty: p.qty, unit: p.unit ?? 'piece' });
  return (
    <li className="ruled rise" style={{ '--i': index } as React.CSSProperties}>
      <span className="gutter">
        {e.status === 'pending' ? <Loader2 size={15} className="motion-safe:animate-spin" aria-hidden />
          : e.status === 'unknown' ? <HelpCircle size={16} className="text-bad" aria-hidden /> : index}
      </span>
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-3 pr-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block leading-snug">{name}</span>
          {e.status === 'ok' ? (
            // Each figure stays in one piece; the line breaks between them.
            <span className="mt-1 flex flex-wrap gap-x-3 text-[13px] leading-snug tabular-nums text-muted [&>span]:whitespace-nowrap">
              <span>Protein {n0(e.protein)} g</span><span>Carbs {n0(e.carbs)} g</span><span>Fat {n0(e.fat)} g</span>
              {e.fibre != null && <span>Fibre {n1(e.fibre)} g</span>}
              {e.sat != null && !!e.fat && <><span>Saturated {n1(e.sat)} g</span><span>Unsaturated {n1(Math.max(0, e.fat - e.sat))} g</span></>}
            </span>
          ) : (
            <span className={`mt-1 block text-[13px] leading-snug ${e.status === 'unknown' ? 'text-bad' : 'text-muted'}`}>
              {e.status === 'pending' ? 'Finding nutrition…' : 'No match found. Tap to add nutrition'}
            </span>
          )}
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block leading-snug">{n0(e.calories)} <span className="text-[13px] text-muted">kcal</span></span>
          <span className="mt-1 block text-[13px] leading-snug text-muted">{amount}</span>
        </span>
      </button>
    </li>
  );
}

function Supplements({ date, items, taken }: { date: string; items: Supplement[]; taken: SupplementLog[] }) {
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const logOf = (s: Supplement) => taken.find(l => l.supplementId === s.id);
  const edited = items.find(s => s.id === editing);

  return (
    <section aria-labelledby="supplements" data-tour="cal-supplements">
      <PartHead id="supplements" icon={Pill} title="Supplements" note={items.length ? `${items.filter(logOf).length} of ${items.length} taken` : 'Repeat every day'} />
      <ul>
        {items.map(s => {
          const log = logOf(s);
          const kcal = (log ?? s).nutrition?.cal;
          return (
            <li key={s.id} className="ruled">
              <label className="gutter h-12 cursor-pointer">
                <input type="checkbox" checked={!!log} className="peer sr-only" aria-label={`${s.name} taken`}
                  onChange={() => {
                    if (log) remove('supplement_logs', log.id);
                    else insert('supplement_logs', { supplementId: s.id, date, dose: s.dose, nutrition: s.nutrition }, dayId(s.id, date));
                  }} />
                <span className="flex h-5 w-5 items-center justify-center rounded border-2 border-muted text-app peer-checked:border-good peer-checked:bg-good peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-good">
                  {log && <Check size={14} strokeWidth={3.5} className="pop" aria-hidden />}
                </span>
              </label>
              <button onClick={() => setEditing(s.id)} aria-label={`Edit ${s.name}`} className="flex min-h-[3rem] w-full min-w-0 items-center gap-3 px-3 py-2 text-left">
                <span className="min-w-0 flex-1 leading-snug">{s.name}</span>
                <span className="max-w-[45%] text-right text-[13px] leading-snug text-muted sm:text-[15px]">
                  {(log ?? s).dose}{kcal ? <span className="block tabular-nums">{Math.round(kcal)} kcal</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="ruled writing"
        onSubmit={e => {
          e.preventDefault();
          if (!name.trim()) return;
          insert('supplements', { name: name.trim(), dose: dose.trim(), nutrition: null, startDate: date, endDate: null });
          if (!items.length) showToast(`${name.trim()} will be on every day from now on`);
          setName(''); setDose('');
          (e.currentTarget.elements[0] as HTMLInputElement).focus();
        }}
      >
        <span className="gutter" aria-hidden><Plus size={16} /></span>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Add a supplement" aria-label="New supplement" maxLength={80}
          className="quiet h-11 min-w-0 flex-1 bg-transparent pl-3 outline-none" />
        <input value={dose} onChange={e => setDose(e.target.value)} placeholder="Dose" aria-label="New supplement dose" maxLength={40}
          className={`quiet h-11 w-20 shrink-0 bg-transparent text-right outline-none ${name.trim() ? '' : 'pr-3'}`} />
        {name.trim() && <button className="min-h-[44px] px-3 font-medium text-good">Add</button>}
      </form>
      {edited && <SupplementEditor key={edited.id} supplement={edited} date={date} onClose={() => setEditing(null)} />}
    </section>
  );
}

/** `good`: more than the target is fine, so it never turns red. */
export function Bar({ label, value, target, unit, stacked, good }: { label: string; value: number; target: number; unit: string; stacked?: boolean; good?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={`flex justify-between gap-x-1 text-[13px] tabular-nums ${stacked ? 'flex-col sm:flex-row' : ''}`}>
        <span className="text-muted">{label}</span>
        <span className="whitespace-nowrap">{value.toLocaleString('en-IN')}<span className="text-muted"> / {target.toLocaleString('en-IN')}{unit}</span></span>
      </div>
      <div className="mt-1">{good ? <Progress label={label} rate={target > 0 ? value / target : 0} /> : <Meter label={label} value={value} max={target} />}</div>
    </div>
  );
}

/** Under the three macros: fibre to reach, saturated fat to stay under, and the rest of the fat. */
export function FinerBars({ total, targets }: { total: Pick<DayTotal, 'fibre' | 'sat' | 'unsat' | 'unsplit'>; targets: Macros }) {
  const t = finerTargets(targets);
  return (
    <>
      <div className="mt-2 grid grid-cols-3 gap-3 sm:gap-5">
        <Bar label="Fibre" value={total.fibre} target={t.fibre} unit=" g" stacked good />
        <Bar label="Saturated" value={total.sat} target={t.sat} unit=" g" stacked />
        <Bar label="Unsaturated" value={total.unsat} target={t.unsat} unit=" g" stacked good />
      </div>
      {total.unsplit > 0 && <p className="mt-1.5 text-[13px] text-muted">{total.unsplit} g of the fat: kind not known</p>}
    </>
  );
}

function DaySummary({ total, targets, uncounted }: { total: DayTotal; targets: Macros | null; uncounted: number }) {
  if (!targets) return null;
  const left = targets.cal - total.cal;
  return (
    <section aria-label="Daily total" data-tour="cal-summary" className="pinned glass-up sticky bottom-0 z-10 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
      <div className="wrap">
        <div className="card px-3.5 py-3">
          <p className="mb-1.5 flex justify-between gap-3 tabular-nums">
            <span className="text-lg font-medium"><Count value={Math.abs(left)} format={v => v.toLocaleString('en-IN')} /> kcal {left >= 0 ? 'left' : 'over'}</span>
            {uncounted > 0 && <span className="text-[13px] text-bad">{uncounted} {uncounted === 1 ? 'line' : 'lines'} not counted</span>}
          </p>
          <Bar label="Calories" value={total.cal} target={targets.cal} unit=" kcal" />
          <div className="mt-2 grid grid-cols-3 gap-3 sm:gap-5">
            <Bar label="Protein" value={total.protein} target={targets.protein} unit=" g" stacked />
            <Bar label="Carbs" value={total.carbs} target={targets.carbs} unit=" g" stacked />
            <Bar label="Fat" value={total.fat} target={targets.fat} unit=" g" stacked />
          </div>
          <FinerBars total={total} targets={targets} />
        </div>
      </div>
    </section>
  );
}
