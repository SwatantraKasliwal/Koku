'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { allowDecimals } from '@/lib/validate';
import { hideToast, useToast } from '@/lib/ui';

/** Modal sheet on the native <dialog>: focus trap, Escape and inert page for free. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // The field the sheet is for, or the sheet itself: never its close button.
    const field = d.querySelector<HTMLInputElement>('[data-autofocus]');
    (field ?? d).focus();
    field?.select();
    return () => d.close();
  }, []);
  // Slide away first, then let go.
  const leave = () => {
    if (leaving) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    setLeaving(true);
    setTimeout(onClose, 170);
  };
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`sheet ${leaving ? 'sheet-out' : ''}`}
      aria-label={title}
      onCancel={e => { e.preventDefault(); leave(); }}
      onMouseDown={e => { if (e.target === ref.current && !ref.current.querySelector('.menu')) leave(); }}
    >
      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-xl font-medium">{title}</h2>
          <button type="button" className="icon-btn -mr-3" onClick={leave} aria-label="Close"><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** A number that runs to its next value instead of jumping. */
export function Count({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { from.current = value; setShown(value); return; }
    const t0 = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - t0) / 450));
      const now = p === 1 ? value : start + (value - start) * (1 - (1 - p) ** 3);
      from.current = now;
      setShown(now);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown === value ? value : Math.round(shown))}</>;
}

/** How much of something is used; turns red past the end. */
export function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className="h-1.5 overflow-hidden rounded-full bg-raised">
      <div className={`bar h-full rounded-full ${value > max ? 'bg-bad' : 'bg-good'}`} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

/** A thin bar for a share of a goal. Never red: going past it is good. */
export function Progress({ rate, label }: { rate: number | null; label: string }) {
  const value = Math.round(Math.min(1, rate ?? 0) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-raised">
      <div className="bar h-full rounded-full bg-good" style={{ width: `${value}%` }} />
    </div>
  );
}

/** `group`: for controls that open a pane, which must not sit inside a <label>. */
export function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: React.ReactNode }) {
  const Box = group ? 'div' : 'label';
  return (
    <Box className="block min-w-0">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </Box>
  );
}

/** Number field that keeps its own text, so "72." survives while typing. NaN = empty. */
export function NumberField({ value, onChange, decimals = 1, ...props }:
  { value: number; onChange: (n: number) => void; decimals?: number }
  & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 10 ** decimals) / 10 ** decimals) : '');
  const [text, setText] = useState(() => show(value));
  const typing = useRef(false);
  useEffect(() => { if (!typing.current) setText(show(value)); });
  return (
    <input
      className="field tabular-nums"
      {...props}
      inputMode={decimals ? 'decimal' : 'numeric'}
      value={text}
      onFocus={() => { typing.current = true; }}
      onBlur={() => { typing.current = false; setText(show(value)); }}
      onChange={e => {
        const t = e.target.value.replace(',', '.');
        if (decimals ? !allowDecimals(t, decimals) : !/^\d*$/.test(t)) return;
        setText(t);
        onChange(t === '' || t === '.' ? NaN : Number(t));
      }}
    />
  );
}

/** A few mutually exclusive choices, as real radio buttons. */
export function Choices<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-raised p-1">
      {options.map(o => (
        <label key={o.value} className="flex-1">
          <input type="radio" className="peer sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
          <span className="flex min-h-[36px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-1 text-center text-sm min-[360px]:px-2 text-muted transition-colors duration-200 peer-checked:bg-thumb peer-checked:font-medium peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-good">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function ToastHost() {
  const toast = useToast();
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex justify-center px-4">
      {toast && (
        <div className="pointer-events-auto flex min-h-[44px] items-center gap-2 toast rounded-xl bg-ink pl-4 pr-2 text-[15px] text-app shadow-lg">
          <span className="py-2 pr-2">{toast.message}</span>
          {toast.undo && (
            <button className="min-h-[36px] shrink-0 rounded-md px-3 font-medium underline underline-offset-4" onClick={() => { toast.undo!(); hideToast(); }}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Text written on the page: grows downwards as it wraps, so no word is ever cut off. */
export function GrowingText({ ref, className = '', singleLine, onEnter, ...props }: {
  ref?: React.RefObject<HTMLTextAreaElement | null>;
  /** Wraps, but Enter doesn't add a line. */
  singleLine?: boolean;
  onEnter?: () => void;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'ref'>) {
  const own = useRef<HTMLTextAreaElement>(null);
  const el = ref ?? own;
  useLayoutEffect(() => {
    const t = el.current!;
    let width = 0;
    const fit = () => {
      const y = window.scrollY;
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight}px`;
      if (window.scrollY !== y) window.scrollTo(0, y);
    };
    fit();
    // Re-wrap when the column changes width (rotation, resizing) or the font arrives.
    const watch = new ResizeObserver(([e]) => {
      if (e.contentRect.width !== width) { width = e.contentRect.width; fit(); }
    });
    watch.observe(t);
    document.fonts.ready.then(() => { if (t.isConnected) fit(); });
    return () => watch.disconnect();
  }, [el, props.value, props.placeholder]);
  return (
    <textarea
      rows={1}
      {...props}
      ref={el}
      className={`quiet block resize-none overflow-hidden bg-transparent outline-none ${className}`}
      onChange={e => {
        if (singleLine && /[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*[\r\n]+\s*/g, ' ');
        props.onChange?.(e);
      }}
      onKeyDown={e => {
        if (singleLine && e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (onEnter) onEnter(); else e.currentTarget.blur();
        }
      }}
    />
  );
}
