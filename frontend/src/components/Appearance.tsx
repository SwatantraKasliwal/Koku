'use client';

import { useState, useSyncExternalStore } from 'react';
import { Check, Shuffle } from 'lucide-react';
import {
  FONTS, PAPERS, getAppearance, setFont, setMode, setPaper, setShuffle, shownLook, subscribeLook, type Appearance as Look,
} from '@/lib/appearance';
import { showToast } from '@/lib/ui';
import { Choices } from './ui';

const SAMPLE = 'A little note to myself…';
const LINES = ['Dream bigger,', 'work harder,', 'stay unstoppable.'];

/** Settings: the paper, the font, light or dark, and the daily shuffle. */
export default function Appearance() {
  const [look, setLook] = useState<Look>(getAppearance);
  const shown = useSyncExternalStore(subscribeLook, shownLook, () => null);
  const refresh = () => setLook(getAppearance());
  if (!shown) return null;
  const fontCss = FONTS.find(f => f.id === shown.font)!.css;
  // The default paper's preview follows light or dark, as the page would.
  const defaultDark = look.mode === 'dark' || (look.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  const stopsShuffle = () => { if (look.shuffle) showToast('Shuffle off: this look stays until you change it'); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0">
          <span className="flex items-center gap-2"><Shuffle size={17} className="shrink-0 text-good" aria-hidden />Shuffle every day</span>
          <span className="block text-sm text-muted">
            A different paper and font each day, never the same as the day before. Choose one yourself to stop.
          </span>
        </p>
        <button className={look.shuffle ? 'btn-soft shrink-0' : 'btn-main shrink-0'} aria-pressed={look.shuffle} aria-label="Shuffle every day"
          onClick={() => {
            setShuffle(!look.shuffle);
            refresh();
            showToast(look.shuffle ? 'Shuffle off: today’s look stays' : 'Shuffle on: a new look every day');
          }}>
          {look.shuffle ? 'Turn off' : 'Turn on'}
        </button>
      </div>

      <fieldset>
        <legend className="pb-1 font-medium">Paper</legend>
        <p className="pb-3 text-sm text-muted">{look.shuffle ? 'Today’s paper is ticked.' : 'The page behind everything you write.'}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {PAPERS.map(p => {
            const on = shown.paper === p.id;
            return (
              <button key={p.id} className="pick group text-left" aria-pressed={on}
                onClick={() => { if (on && !look.shuffle) return; stopsShuffle(); setPaper(p.id); refresh(); }}>
                <span data-paper={p.id} className={`paper-tile${p.id === 'default' && defaultDark ? ' dark' : ''}`} style={{ fontFamily: fontCss }}>
                  <span className="block truncate pr-5 text-[15px] font-medium">{SAMPLE}</span>
                  <span className="mt-1.5 block text-[13px] leading-snug text-muted">{LINES.map(l => <span key={l} className="block truncate">{l}</span>)}</span>
                  {on && <Tick />}
                </span>
                <span className="mt-2 block px-0.5 text-[15px] font-medium leading-tight">{p.name}</span>
                <span className="block px-0.5 text-[13px] text-muted">{p.note}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="pb-1 font-medium">Font</legend>
        <p className="pb-3 text-sm text-muted">{look.shuffle ? 'Today’s font is ticked.' : 'Every page and number is set in it.'}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {FONTS.map(f => {
            const on = shown.font === f.id;
            return (
              <button key={f.id} className="pick text-left" aria-pressed={on}
                onClick={() => { if (on && !look.shuffle) return; stopsShuffle(); setFont(f.id); refresh(); }}>
                <span className="font-tile" data-font={f.id} style={{ fontFamily: f.css }}>
                  <span className="block truncate pr-5 text-[15px] font-medium">{SAMPLE}</span>
                  <span className="mt-1.5 block text-[13px] leading-snug text-muted">{LINES.map(l => <span key={l} className="block truncate">{l}</span>)}</span>
                  {on && <Tick />}
                </span>
                <span className="mt-2 block px-0.5 text-[15px] font-medium leading-tight">{f.name}</span>
                <span className="block px-0.5 text-[13px] text-muted">{f.family}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <p className="pb-2 font-medium">Light or dark</p>
        <Choices label="Light or dark" value={look.mode} onChange={m => { setMode(m); refresh(); }}
          options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <p className="mt-2 text-sm text-muted">
          {shown.paper === 'default'
            ? 'For the Koku default paper.'
            : 'For the Koku default paper. The other papers keep their own colours; Midnight is the dark one.'}
        </p>
      </div>
    </div>
  );
}

function Tick() {
  return (
    <span className="tick absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full" aria-hidden>
      <Check size={15} strokeWidth={3} />
    </span>
  );
}
