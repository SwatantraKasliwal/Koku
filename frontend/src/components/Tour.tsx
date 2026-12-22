'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { go, useRoute } from '@/lib/route';
import { hasSeen, markSeen, TOUR_IDS, TOURS, type TourId } from '@/lib/tours';
import { useWhenIdle } from '@/lib/ui';

/** Room around the element shown, between it and the card, and to the window's edge. */
const PAD = 6, GAP = 12, EDGE = 12;

const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

/**
 * The element a step points at: the first one marked for it that is on screen. A list taller
 * than most of the window is shown by its first item, so the light stays on one thing.
 */
function find(target?: string): HTMLElement | null {
  if (!target) return null;
  let el = [...document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)].find(shown) ?? null;
  for (let depth = 0; el && depth < 3 && el.getBoundingClientRect().height > window.innerHeight * 0.6; depth++) {
    const first = [...el.children].find(shown) as HTMLElement | undefined;
    if (!first) break;
    el = first;
  }
  return el;
}

/**
 * A section's tour: started the first time the section opens on this device, once nothing
 * else is open, or at once when Settings asks for it.
 */
export function Tour({ id }: { id: TourId }) {
  const route = useRoute();
  const whenIdle = useWhenIdle();
  const [on, setOn] = useState(false);
  const asked = route.tour === id;

  useEffect(() => {
    if (asked) {
      setOn(true);
      go({ ...route, tour: undefined }, { replace: true });
      return;
    }
    if (hasSeen(id)) return;
    let cancel = () => {};
    // Let the page arrive first. Checked again at the start: it may have been seen by then.
    const t = setTimeout(() => { cancel = whenIdle(() => { if (!hasSeen(id)) setOn(true); }); }, 800);
    return () => { clearTimeout(t); cancel(); };
    // The route is read only to take the request off it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, id, whenIdle]);

  const stop = useCallback(() => setOn(false), []);
  return on ? <TourSteps id={id} onEnd={stop} /> : null;
}

type Box = { top: number; left: number; width: number; height: number };
const same = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

function TourSteps({ id, onEnd }: { id: TourId; onEnd: () => void }) {
  const tour = TOURS[id];
  const ids = useId();
  // Steps whose part isn't on this page (no credit cards, say) are left out.
  const [order, setOrder] = useState<number[] | null>(null);
  const [p, setP] = useState(0);
  const [spot, setSpot] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const o = tour.steps.flatMap((s, k) => (!s.optional || find(s.target) ? [k] : []));
      if (o.length) setOrder(o); else onEnd();
    }, 250);
    return () => clearTimeout(t);
  }, [tour, onEnd]);

  // The page underneath can't be reached while the tour is on; focus comes back after.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const others = [...document.body.children].filter(el => !el.classList.contains('tour') && !el.hasAttribute('inert'));
    others.forEach(el => el.setAttribute('inert', ''));
    return () => { others.forEach(el => el.removeAttribute('inert')); before?.focus?.({ preventScroll: true }); };
  }, []);

  const step = order ? tour.steps[order[p]] : null;

  // Bring the step's part into view, and keep up with it while the page scrolls or settles.
  useLayoutEffect(() => {
    if (!step) return;
    const el = find(step.target);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    const measure = () => {
      const e = find(step.target);
      const r = e?.getBoundingClientRect();
      const box = r ? {
        top: Math.max(EDGE / 2, r.top - PAD), left: Math.max(EDGE / 2, r.left - PAD),
        width: 0, height: 0,
      } : null;
      if (r && box) {
        box.width = Math.min(window.innerWidth - EDGE / 2, r.right + PAD) - box.left;
        box.height = Math.min(window.innerHeight - EDGE / 2, r.bottom + PAD) - box.top;
        if (box.height <= 0) { setSpot(null); return; }
      }
      setSpot(s => (same(s, box) ? s : box));
    };
    measure();
    let frame = 0;
    const until = performance.now() + 900;   // a smooth scroll takes about this long
    const follow = () => { measure(); if (performance.now() < until) frame = requestAnimationFrame(follow); };
    frame = requestAnimationFrame(follow);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [step]);

  // The card goes under the part, or over it, or at the foot of the window when neither fits.
  useLayoutEffect(() => {
    const c = card.current;
    if (!c || !step) return;
    const w = c.offsetWidth, h = c.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (!spot) { setPos({ top: Math.max(EDGE, (vh - h) / 2), left: (vw - w) / 2 }); return; }
    const below = spot.top + spot.height + GAP, above = spot.top - GAP - h;
    const top = below + h <= vh - EDGE ? below : above >= EDGE ? above : vh - h - EDGE;
    const left = Math.min(vw - w - EDGE, Math.max(EDGE, spot.left + spot.width / 2 - w / 2));
    setPos(q => (q && q.top === top && q.left === left ? q : { top, left }));
  }, [spot, step]);

  useEffect(() => { if (step) next.current?.focus({ preventScroll: true }); }, [step]);

  if (!order || !step) return null;
  const last = p === order.length - 1;
  const firstOfAll = id === 'home' && p === 0 && TOUR_IDS.some(t => t !== 'home' && !hasSeen(t));
  const end = (all = false) => { if (all) markSeen(...TOUR_IDS); else markSeen(id); onEnd(); };
  const forward = () => (last ? end() : setP(p + 1));
  const back = () => { if (p > 0) setP(p - 1); };

  return createPortal(
    <div className="tour fixed inset-0 z-40" onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); end(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); forward(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
      else if (e.key === 'Tab') {
        // Round and round the card's own buttons.
        const all = [...card.current!.querySelectorAll<HTMLElement>('button')];
        const at = all.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
      }
    }}>
      <div className={`absolute inset-0 ${spot ? '' : 'tour-dim'}`} />
      {spot && <div aria-hidden className="tour-spot" style={spot} />}
      <div
        ref={card} role="dialog" aria-modal="true" aria-labelledby={`${ids}t`} aria-describedby={`${ids}d`}
        className="tour-card" style={pos ?? { visibility: 'hidden', top: 0, left: 0 }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] tabular-nums text-muted">{tour.name} · {p + 1} of {order.length}</span>
          <button className="icon-btn -my-2 -mr-3" aria-label="Close tour" onClick={() => end()}><X size={18} /></button>
        </div>
        <h2 id={`${ids}t`} className="text-lg font-medium leading-snug">{step.title}</h2>
        <p id={`${ids}d`} className="mt-1 text-[15px] leading-relaxed text-muted">{step.text}</p>
        <div className="mt-3 flex gap-1" aria-hidden>
          {order.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all duration-200 ${k === p ? 'w-4 bg-good' : 'w-1.5 bg-raised'}`} />)}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button className="-ml-1 min-h-[44px] px-1 text-[15px] text-muted hover:text-ink" onClick={() => end(firstOfAll)}>
            {firstOfAll ? 'Skip all tours' : 'Skip'}
          </button>
          <span className="flex-1" />
          {p > 0 && <button className="btn-soft !min-h-[40px] !px-3.5" onClick={back}>Back</button>}
          <button ref={next} className="btn-main !min-h-[40px] !px-4" onClick={forward}>{last ? 'Done' : p === 0 && !step.target ? 'Show me' : 'Next'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
