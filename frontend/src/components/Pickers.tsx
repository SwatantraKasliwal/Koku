'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, dayMonth, daysOfMonth, monthName, monthStart, shortDate, today, weekday } from '@/lib/dates';

const GAP = 6, EDGE = 8, TALLEST = 340;

/** Arrow keys, Home and End between the options of a menu. `across` = options per row. */
function move(e: React.KeyboardEvent<HTMLElement>, across: number) {
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-opt]')];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const step = { ArrowRight: across > 1 ? 1 : 0, ArrowLeft: across > 1 ? -1 : 0, ArrowDown: across, ArrowUp: -across }[e.key];
  let next: HTMLButtonElement | undefined;
  if (step) { next = all[at + step]; while (next?.disabled) next = all[all.indexOf(next) + step]; }
  else if (e.key === 'Home') next = all.find(o => !o.disabled);
  else if (e.key === 'End') next = all.findLast(o => !o.disabled);
  else if (across === 1 && e.key.length === 1 && /\S/.test(e.key)) {
    const hit = (o: HTMLButtonElement) => o.textContent!.trim().toLowerCase().startsWith(e.key.toLowerCase());
    next = all.slice(at + 1).find(hit) ?? all.find(hit);
  } else return;
  e.preventDefault();
  next?.focus();
}

/**
 * A pane hung on its button, in the browser's top layer: never clipped by a card or sheet,
 * closed by Escape, the back gesture or a tap outside.
 */
function Pane({ anchor, onClose, width, across = 1, children, ...aria }: {
  anchor: React.RefObject<HTMLButtonElement | null>; onClose: () => void; width?: number; across?: number; children: React.ReactNode;
} & Pick<React.AriaAttributes, 'aria-label'> & { role: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, body = el.firstElementChild as HTMLElement;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const w = Math.min(width ?? Math.max(r.width, 176), vw - 2 * EDGE);
      el.style.width = `${w}px`;
      const tall = body.scrollHeight, below = vh - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE;
      const up = tall > below && above > below;
      el.style.maxHeight = `${Math.min(width ? Infinity : TALLEST, Math.max(120, up ? above : below))}px`;
      el.style.left = `${Math.max(EDGE, Math.min(r.left, vw - w - EDGE))}px`;
      el.style.top = up ? 'auto' : `${r.bottom + GAP}px`;
      el.style.bottom = up ? `${vh - r.top + GAP}px` : 'auto';
      el.style.transformOrigin = up ? 'bottom' : 'top';
    };
    el.showPopover?.();
    place();
    const on = el.querySelector<HTMLElement>('[data-on]') ?? el.querySelector<HTMLElement>('[data-opt]:not(:disabled)');
    if (on && across === 1) body.scrollTop = on.offsetTop - body.clientHeight / 2 + on.offsetHeight / 2;
    on?.focus({ preventScroll: true });
    const onScroll = (e: Event) => { if (!el.contains(e.target as Node)) place(); };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', onScroll, true); };
  }, [anchor, width, across]);
  return (
    <div ref={ref} popover="auto" className="menu" onToggle={e => { if (e.newState === 'closed') onClose(); }} onKeyDown={e => move(e, across)} {...aria}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">{children}</div>
    </div>
  );
}

/** Opens on one press and closes on the next, though the press outside the pane has closed it already. */
function usePane() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const close = () => setOpen(false);
  return {
    anchor, open, close,
    /** After a choice: back to the button. */
    done: () => { setOpen(false); anchor.current?.focus({ preventScroll: true }); },
    trigger: {
      ref: anchor, type: 'button' as const, 'aria-expanded': open,
      onPointerDown: () => { wasOpen.current = open; },
      onClick: () => { setOpen(!wasOpen.current); wasOpen.current = false; },
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } },
    },
  };
}

export interface Option<T> { value: T; label: string; /** An action below the choices, such as "Edit list". */ action?: boolean }

export function Select<T extends string | number>({ label, value, options, onChange, className = '', placeholder = 'Choose…' }: {
  label: string; value: T; options: readonly Option<T>[]; onChange: (v: T) => void; className?: string; placeholder?: string;
}) {
  const p = usePane();
  const now = options.find(o => o.value === value && !o.action);
  return (
    <>
      <button {...p.trigger} aria-haspopup="listbox" aria-label={`${label}: ${now?.label ?? 'not chosen'}`} className={`field flex items-center gap-2 text-left ${className}`}>
        <span className={`min-w-0 flex-1 truncate ${now ? '' : 'text-muted'}`}>{now?.label ?? placeholder}</span>
        <ChevronDown size={17} aria-hidden className={`shrink-0 text-muted transition-transform duration-200 ${p.open ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pane anchor={p.anchor} onClose={p.close} role="listbox" aria-label={label}>
          {options.map((o, i) => (
            <button
              key={o.value} type="button" role="option" aria-selected={o === now} data-opt data-on={o === now || undefined} tabIndex={-1}
              onClick={() => { p.done(); onChange(o.value); }}
              className={`option ${o.action ? 'text-good' : ''} ${o.action && i > 0 ? 'mt-1.5 before:absolute before:inset-x-2 before:-top-1 before:border-t before:border-line' : ''}`}
            >
              <span className="min-w-0 flex-1">{o.label}</span>
              {o === now && <Check size={17} strokeWidth={2.5} className="shrink-0 text-good" aria-hidden />}
            </button>
          ))}
        </Pane>
      )}
    </>
  );
}

const DAY = 'flex aspect-square items-center justify-center rounded-full text-[15px] tabular-nums disabled:opacity-25 enabled:hover:bg-raised';
const ON = '!bg-ink font-medium text-app';

/** One day between `min` and `max`, from a month on a pane. `chip`: in the space of "17 Dec". */
export function DatePicker({ value, min, max, onChange, chip, label = 'Date' }: {
  value: string; min: string; max: string; onChange: (iso: string) => void; chip?: boolean; label?: string;
}) {
  const p = usePane();
  const [month, setMonth] = useState(monthStart(value));
  const now = today();
  return (
    <>
      <button {...p.trigger} onClick={() => { setMonth(monthStart(value)); p.trigger.onClick(); }} aria-haspopup="dialog" aria-label={`${label}: ${shortDate(value)}`}
        className={`field flex items-center gap-2 whitespace-nowrap ${chip ? 'w-auto shrink-0 !px-2.5 text-[15px]' : 'text-left'}`}>
        <CalendarDays size={17} strokeWidth={1.75} className={`shrink-0 text-muted ${chip ? 'hidden sm:block' : ''}`} aria-hidden />
        {chip ? dayMonth(value) : shortDate(value)}
      </button>
      {p.open && (
        <Pane anchor={p.anchor} onClose={p.close} width={300} across={7} role="dialog" aria-label={label}>
          <div className="flex items-center justify-between pb-1">
            <button type="button" className="icon-btn" aria-label="Month before" disabled={month <= monthStart(min)} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={19} /></button>
            <p className="font-medium" aria-live="polite">{monthName(month)}</p>
            <button type="button" className="icon-btn" aria-label="Month after" disabled={month >= monthStart(max)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={19} /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} aria-hidden className="pb-1 text-center text-xs text-muted">{d}</span>)}
            {daysOfMonth(month).map((d, i) => (
              <button
                key={d} type="button" data-opt data-on={d === value || undefined} aria-pressed={d === value} aria-label={shortDate(d)} tabIndex={d === value ? 0 : -1}
                disabled={d < min || d > max} onClick={() => { p.done(); onChange(d); }}
                style={i === 0 ? { gridColumnStart: weekday(d) + 1 } : undefined}
                className={`${DAY} ${d === value ? ON : d === now ? 'font-medium text-good' : ''}`}
              >{Number(d.slice(8))}</button>
            ))}
          </div>
        </Pane>
      )}
    </>
  );
}

export const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** A day that comes back every month, such as a billing date. */
export function DayOfMonth({ label, value, onChange }: { label: string; value: number | null; onChange: (day: number) => void }) {
  const p = usePane();
  return (
    <>
      <button {...p.trigger} aria-haspopup="dialog" aria-label={`${label}: ${value ? ordinal(value) : 'not chosen'}`} className="field flex items-center gap-2 text-left">
        <span className={`min-w-0 flex-1 truncate ${value ? '' : 'text-muted'}`}>{value ? ordinal(value) : 'Choose…'}</span>
        <CalendarDays size={17} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
      </button>
      {p.open && (
        <Pane anchor={p.anchor} onClose={p.close} width={300} across={7} role="dialog" aria-label={label}>
          <p className="px-2 pb-1.5 pt-1 text-sm text-muted">Day of every month</p>
          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
              <button key={d} type="button" data-opt data-on={d === value || undefined} aria-pressed={d === value} aria-label={ordinal(d)} tabIndex={d === (value ?? 1) ? 0 : -1}
                onClick={() => { p.done(); onChange(d); }} className={`${DAY} ${d === value ? ON : ''}`}>{d}</button>
            ))}
          </div>
        </Pane>
      )}
    </>
  );
}
