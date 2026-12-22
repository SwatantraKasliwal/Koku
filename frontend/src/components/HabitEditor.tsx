'use client';

import { useState } from 'react';
import { Archive, ArchiveRestore, Link2, Pause, Play } from 'lucide-react';
import { addDays, dayMonth, firstOpenDay, today } from '@/lib/dates';
import {
  bitCount, CATEGORIES, categoryName, DAY_NAMES, goalFor, goalText, LINKS, statusOn, weekOf, type HabitData,
} from '@/lib/habits';
import type { HabitCategory, HabitLink, HabitStatus } from '@/lib/types';
import { DatePicker, Select } from './Pickers';
import { canMoveStart, createHabit, deleteHabit, editHabit, setStatus } from './rhythmData';
import { Choices, Field, Sheet } from './ui';

/** How far ahead a habit may be set to begin. */
const START_AHEAD = 60;

const TARGETS = [1, 2, 3, 4, 5, 6, 7].map(n => ({ value: n, label: String(n) }));
const LINK_OPTIONS: { value: HabitLink | 'none'; label: string }[] = [
  { value: 'none', label: 'Ticked by me' },
  ...(Object.keys(LINKS) as HabitLink[]).map(k => ({ value: k, label: `From ${LINKS[k].label}` })),
];

/** Create a habit, or change one: a new goal holds from this week on, and earlier weeks keep theirs. */
export default function HabitEditor({ data, preset, onClose }: {
  data?: HabitData; preset?: { name: string; category: HabitCategory; target: number }; onClose: () => void;
}) {
  const now = today();
  const h = data?.habit;
  const goal = data ? goalFor(data.goals, weekOf(now) > weekOf(data.habit.startDate) ? weekOf(now) : weekOf(data.habit.startDate)) : null;
  const [name, setName] = useState(h?.name ?? preset?.name ?? '');
  const [description, setDescription] = useState(h?.description ?? '');
  const [category, setCategory] = useState<HabitCategory>(h?.category ?? preset?.category ?? 'fitness');
  const [mode, setMode] = useState<'any' | 'days'>(goal?.weekdays ? 'days' : 'any');
  const [target, setTarget] = useState(goal?.target ?? preset?.target ?? 3);
  const [weekdays, setWeekdays] = useState(goal?.weekdays || 0b0010101);
  const [startDate, setStartDate] = useState(h?.startDate ?? now);
  const [link, setLink] = useState<HabitLink | 'none'>(h?.link ?? 'none');
  const [error, setError] = useState('');
  const status = data ? statusOn(data.states, now) : 'active';
  const movable = !data || canMoveStart(data, now);
  const min = h && h.startDate < firstOpenDay() ? h.startDate : firstOpenDay();

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setError('Give the habit a name.'); return; }
    if (mode === 'days' && !weekdays) { setError('Choose at least one day.'); return; }
    const input = {
      name: n.slice(0, 80), description: description.trim().slice(0, 300), category, link: link === 'none' ? null : link,
      startDate, target: mode === 'days' ? bitCount(weekdays) : target, weekdays: mode === 'days' ? weekdays : 0,
    };
    if (data) editHabit(data, input, now); else createHabit(input);
    onClose();
  };
  const change = (s: HabitStatus) => { if (h) setStatus(h, s, now); onClose(); };

  return (
    <Sheet title={h ? 'Edit habit' : 'New habit'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4 pt-1" noValidate>
        <Field label="Name">
          <input className="field" data-autofocus={h ? undefined : true} value={name} maxLength={80} placeholder="Workout, reading, a walk…"
            onChange={e => { setName(e.target.value); setError(''); }} aria-invalid={!!error && !name.trim()} />
        </Field>
        <Field label="Why it matters, or how (optional)">
          <input className="field" value={description} maxLength={300} placeholder="30 minutes, before breakfast" onChange={e => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Category" group>
            <Select label="Category" value={category} options={CATEGORIES} onChange={setCategory} />
          </Field>
          <Field label="Starts" group hint={movable ? undefined : `Since ${dayMonth(startDate)}`}>
            {movable
              ? <DatePicker label="Starts" value={startDate} min={min} max={addDays(now, START_AHEAD)} onChange={setStartDate} />
              : <p className="field flex items-center text-muted">{dayMonth(startDate)}</p>}
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="pb-1 text-sm text-muted">Weekly goal</legend>
          <Choices label="Which days" value={mode} onChange={m => { setMode(m); setError(''); }}
            options={[{ value: 'any', label: 'Any days' }, { value: 'days', label: 'Chosen days' }]} />
          {mode === 'any' ? (
            <div>
              <Choices label="Times a week" value={target} onChange={setTarget} options={TARGETS} />
              <p className="mt-1.5 text-sm text-muted">{goalText(target, 0)}, on whichever days suit you.</p>
            </div>
          ) : (
            <div>
              <div role="group" aria-label="Days of the week" className="grid grid-cols-7 gap-1">
                {DAY_NAMES.map((d, i) => {
                  const on = (weekdays & (1 << i)) !== 0;
                  return (
                    <button key={d} type="button" aria-pressed={on} onClick={() => { setWeekdays(w => w ^ (1 << i)); setError(''); }}
                      className={`min-h-[44px] rounded-xl text-sm ${on ? 'bg-ink font-medium text-app' : 'bg-raised text-muted'}`}>{d}</button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-sm text-muted">{weekdays ? `${goalText(bitCount(weekdays), weekdays)}: ${bitCount(weekdays)} a week` : 'No days chosen'}</p>
            </div>
          )}
          {data && <p className="text-sm text-muted">A new goal counts from this week on. Earlier weeks keep the goal they had.</p>}
        </fieldset>

        <Field label="Counted" group hint={link === 'none' ? 'You tick the days yourself.' : `${LINKS[link].detail}. You can still tick other days yourself.`}>
          <Select label="Counted" value={link} options={LINK_OPTIONS} onChange={setLink} />
        </Field>

        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <div className="flex flex-wrap gap-3">
          {data && status !== 'archived' && (
            <button type="button" className="btn-soft" onClick={() => change(status === 'paused' ? 'active' : 'paused')}>
              {status === 'paused' ? <><Play size={17} aria-hidden />Resume</> : <><Pause size={17} aria-hidden />Pause</>}
            </button>
          )}
          {data && (
            <button type="button" className="btn-soft" onClick={() => change(status === 'archived' ? 'active' : 'archived')}>
              {status === 'archived' ? <><ArchiveRestore size={17} aria-hidden />Restore</> : <><Archive size={17} aria-hidden />Archive</>}
            </button>
          )}
          <button className="btn-main min-w-[8rem] flex-1">{h ? 'Save' : 'Add habit'}</button>
        </div>
        {data && (
          <p className="border-t border-line pt-3 text-sm text-muted">
            Pausing or archiving keeps every day on record.{' '}
            <button type="button" className="min-h-[36px] font-medium text-bad" onClick={() => { deleteHabit(data.habit); onClose(); }}>Delete it with its history</button>
          </p>
        )}
      </form>
    </Sheet>
  );
}

// ─── Every habit, by status ─────────────────────────────────────────────────

const GROUPS: { status: HabitStatus; title: string; empty?: string }[] = [
  { status: 'active', title: 'Active', empty: 'No active habits.' },
  { status: 'paused', title: 'Paused' },
  { status: 'archived', title: 'Archived' },
];

export function HabitList({ data, onEdit }: { data: HabitData[]; onEdit: (d: HabitData) => void }) {
  const now = today();
  const by = (s: HabitStatus) => data.filter(d => statusOn(d.states, now) === s);
  return (
    <div className="space-y-5">
      {GROUPS.map(({ status, title, empty }) => {
        const list = by(status);
        if (!list.length && !empty) return null;
        return (
          <section key={status} aria-labelledby={`habits-${status}`}>
            <h2 id={`habits-${status}`} className="mb-1 flex items-baseline justify-between text-sm text-muted">
              <span>{title}</span><span className="tabular-nums">{list.length}</span>
            </h2>
            {list.length === 0 ? <p className="py-3 text-muted">{empty}</p> : (
              <ul className="card divide-y divide-[var(--line)] overflow-hidden">
                {list.map((d, i) => <HabitRow key={d.habit.id} d={d} status={status} now={now} index={i} onEdit={() => onEdit(d)} />)}
              </ul>
            )}
          </section>
        );
      })}
      <p className="text-[13px] text-muted">Paused habits ask nothing of the weeks they are paused. Archived ones leave the register but stay in the insights for the weeks they ran.</p>
    </div>
  );
}

function HabitRow({ d, status, now, index, onEdit }: { d: HabitData; status: HabitStatus; now: string; index: number; onEdit: () => void }) {
  const h = d.habit;
  const goal = goalFor(d.goals, weekOf(now)) ?? d.goals.at(-1) ?? d.goals[0];
  const since = h.startDate > now ? `starts ${dayMonth(h.startDate)}` : `since ${dayMonth(h.startDate)}`;
  return (
    <li className="rise flex items-center gap-1 pr-1.5" style={{ '--i': index } as React.CSSProperties}>
      <button onClick={onEdit} className="flex min-h-[4rem] min-w-0 flex-1 flex-col justify-center px-3.5 py-2 text-left hover:bg-raised">
        <span className="flex items-center gap-1.5 font-medium leading-snug">
          <span className="min-w-0">{h.name}</span>
          {h.link && <Link2 size={14} className="shrink-0 text-muted" aria-label={`Counted from ${LINKS[h.link].label}`} />}
        </span>
        <span className="text-[13px] leading-snug text-muted">
          {categoryName(h.category)}{goal ? ` · ${goalText(goal.target, goal.weekdays)}` : ''} · {since}
        </span>
        {h.description && <span className="line-clamp-1 text-[13px] leading-snug text-muted">{h.description}</span>}
      </button>
      {status !== 'archived' && (
        <button className="icon-btn" aria-label={status === 'paused' ? `Resume ${h.name}` : `Pause ${h.name}`}
          onClick={() => setStatus(h, status === 'paused' ? 'active' : 'paused', now)}>
          {status === 'paused' ? <Play size={18} /> : <Pause size={18} />}
        </button>
      )}
      <button className="icon-btn" aria-label={status === 'archived' ? `Restore ${h.name}` : `Archive ${h.name}`}
        onClick={() => setStatus(h, status === 'archived' ? 'active' : 'archived', now)}>
        {status === 'archived' ? <ArchiveRestore size={18} /> : <Archive size={18} />}
      </button>
    </li>
  );
}

