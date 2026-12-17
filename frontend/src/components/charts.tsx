'use client';

import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, daysOfMonth, monthName, monthStart, today, weekday } from '@/lib/dates';
import { niceMax } from '@/lib/analysis';

/** Previous and next month, never past the current one nor before there is data. */
export function MonthNav({ month, min, max = monthStart(today()), onChange }: {
  month: string; min: string; max?: string; onChange: (month: string) => void;
}) {
  return (
    <div className="-ml-3 flex items-center">
      <button className="icon-btn" aria-label="Previous month" disabled={month <= min} onClick={() => onChange(addMonths(month, -1))}><ChevronLeft size={20} /></button>
      <h2 className="min-w-[8.5rem] text-center font-medium" aria-live="polite">{monthName(month)}</h2>
      <button className="icon-btn" aria-label="Next month" disabled={month >= max} onClick={() => onChange(addMonths(month, 1))}><ChevronRight size={20} /></button>
    </div>
  );
}

export interface Cell { text: string; tone: 'over' | 'within' | 'plain' | 'missed'; label: string }

const CELL = {
  over: 'day-over',
  within: 'day-within',
  plain: 'bg-raised',
  missed: 'border border-dashed border-muted text-muted',
  empty: 'text-muted',
};

/** A month on a calendar: the figure for every day, printed, with its colour as a second cue. */
export function Calendar({ month, cells, selected, onSelect }: {
  month: string; cells: ReadonlyMap<string, Cell>; selected: string | null; onSelect: (date: string) => void;
}) {
  const days = daysOfMonth(month);
  const now = today();
  return (
    <div className="grid grid-cols-7 gap-1">
      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} aria-hidden className="pb-1 text-center text-xs text-muted">{d}</span>)}
      {days.map((date, i) => {
        const c = cells.get(date);
        return (
          <button
            key={date} type="button" disabled={date > now} aria-pressed={date === selected}
            aria-label={`${Number(date.slice(8))} ${monthName(date)}${c ? `, ${c.label}` : ''}`}
            onClick={() => onSelect(date)}
            style={{ '--i': i / 3, gridColumnStart: i === 0 ? weekday(date) + 1 : undefined } as React.CSSProperties}
            className={`rise flex min-h-[2.9rem] flex-col items-center justify-center rounded-xl tabular-nums disabled:opacity-40 ${CELL[c?.tone ?? 'empty']} ${
              date === selected ? 'outline outline-2 outline-offset-1 outline-ink' : ''}`}
          >
            <span className={`text-sm leading-tight ${date === now ? 'font-semibold underline underline-offset-2' : ''}`}>{Number(date.slice(8))}</span>
            {c?.text && <span className="text-[10px] leading-tight sm:text-xs">{c.text}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The data point nearest the pointer, so a thin bar never has to be hit exactly. */
function useNearest(count: number, at: (fraction: number) => number) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const find = (x: number) => {
    const b = ref.current!.getBoundingClientRect();
    return Math.min(count - 1, Math.max(0, at((x - b.left) / b.width)));
  };
  return {
    ref, index: index !== null && index < count ? index : null,
    find,
    handlers: {
      onPointerMove: (e: React.PointerEvent) => setIndex(find(e.clientX)),
      onPointerDown: (e: React.PointerEvent) => setIndex(find(e.clientX)),
      onPointerLeave: () => setIndex(null),
    },
  };
}

function Plot({ top, bottom = 0, format, height, children, ticks }: {
  top: number; bottom?: number; format: (n: number) => string; height: string; children: React.ReactNode; ticks: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[2.6rem_minmax(0,1fr)]">
      <div aria-hidden className={`relative ${height} text-[11px] tabular-nums text-muted`}>
        {[1, 0.5, 0].map(f => (
          <span key={f} className="absolute right-2 translate-y-1/2 leading-none" style={{ bottom: `${f * 100}%` }}>{format(bottom + (top - bottom) * f)}</span>
        ))}
      </div>
      <div className={`relative ${height}`}>
        {[1, 0.5, 0].map(f => <span key={f} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 100}%` }} />)}
        {children}
      </div>
      <span />
      <div aria-hidden className="relative h-5 text-[11px] tabular-nums text-muted">{ticks}</div>
    </div>
  );
}

export interface BarItem { key: string; value: number; over?: boolean; tick?: string; detail: string }

/** Bars from zero, with the exact figure of the touched one written above. */
export function Bars({ title, items, target, format, summary, onSelect, selected }: {
  title: string; items: BarItem[]; target?: number; format: (n: number) => string; summary: string;
  onSelect?: (key: string) => void; selected?: string | null;
}) {
  const near = useNearest(items.length, f => Math.floor(f * items.length));
  const top = niceMax(Math.max(target ?? 0, ...items.map(i => i.value)));
  const shown = near.index ?? items.findIndex(i => i.key === selected);
  return (
    <figure>
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-[13px] tabular-nums text-muted">{items[shown]?.detail ?? (target ? `Dashed line: target ${format(target)}` : '')}</span>
      </figcaption>
      <Plot top={top} format={format} height="h-36"
        ticks={items.map((it, i) => it.tick && (
          <span key={it.key} className="absolute top-1.5 -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / items.length) * 100}%` }}>{it.tick}</span>
        ))}>
        <div
          ref={near.ref} role="img" aria-label={summary} {...near.handlers}
          onClick={e => onSelect?.(items[near.find(e.clientX)].key)}
          className={`absolute inset-0 flex touch-pan-y items-end ${onSelect ? 'cursor-pointer' : ''}`}
        >
          {items.map((it, i) => (
            <span key={it.key} className={`flex h-full flex-1 items-end justify-center px-px ${i === shown ? 'bg-ink/10' : ''}`}>
              <span className={`grow w-full max-w-[1.75rem] rounded-t ${it.over ? 'bg-over' : 'bg-within'}`}
                style={{ height: `${(it.value / top) * 100}%`, minHeight: it.value > 0 ? 2 : 0, '--i': i } as React.CSSProperties} />
            </span>
          ))}
        </div>
        {!!target && <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ink/70" style={{ bottom: `${(target / top) * 100}%` }} />}
      </Plot>
    </figure>
  );
}

export interface Point { key: string; x: number; y: number; detail: string }

/** A line over real dates: a gap of a month looks like a month. */
export function Trend({ title, points, format, summary, from, to }: {
  title: string; points: Point[]; format: (n: number) => string; summary: string; from: string; to: string;
}) {
  const x0 = points[0].x, span = Math.max(1, points[points.length - 1].x - x0);
  const ys = points.map(p => p.y);
  const bottom = Math.floor(Math.min(...ys) - 1), top = Math.ceil(Math.max(...ys) + 1);
  const left = (p: Point) => (points.length === 1 ? 50 : ((p.x - x0) / span) * 100);
  const up = (p: Point) => ((p.y - bottom) / (top - bottom)) * 100;
  const near = useNearest(points.length, f =>
    points.reduce((best, p, i) => (Math.abs(left(p) - f * 100) < Math.abs(left(points[best]) - f * 100) ? i : best), 0));
  const shown = near.index ?? points.length - 1;
  return (
    <figure>
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-[13px] tabular-nums text-muted">{points[shown].detail}</span>
      </figcaption>
      <Plot top={top} bottom={bottom} format={format} height="h-32"
        ticks={points.length > 1 && <><span className="absolute left-0 top-1.5">{from}</span><span className="absolute right-0 top-1.5">{to}</span></>}>
        <div ref={near.ref} role="img" aria-label={summary} {...near.handlers} className="absolute inset-0 touch-pan-y">
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="draw h-full w-full overflow-visible">
            <polyline points={points.map(p => `${left(p)},${100 - up(p)}`).join(' ')} fill="none" stroke="var(--within)" strokeWidth={2}
              strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span aria-hidden className="absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-within ring-2 ring-app"
            style={{ left: `${left(points[shown])}%`, bottom: `${up(points[shown])}%` }} />
        </div>
      </Plot>
    </figure>
  );
}

export const Card = ({ label, children }: { label?: string; children: React.ReactNode }) => (
  <section aria-label={label} className="card p-3.5">{children}</section>
);

/** A headline number with what it counts. */
export function Stat({ value, label, tone }: { value: string; label: string; tone?: 'over' }) {
  return (
    <div className="min-w-0">
      <dd className={`text-2xl font-medium tabular-nums ${tone === 'over' ? 'text-bad' : ''}`}>{value}</dd>
      <dt className="text-[13px] leading-snug text-muted">{label}</dt>
    </div>
  );
}
