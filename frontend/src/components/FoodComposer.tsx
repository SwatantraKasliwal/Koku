'use client';

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, PencilLine, Plus, Search, X } from 'lucide-react';
import { exactFood, isConfident, ownFoods, parseLine, recentDishes, withName, type Food } from '@/lib/foodLine';
import { useSuggestions } from '@/lib/foodSearch';
import { useRows } from '@/lib/store';
import type { FoodEntry } from '@/lib/types';
import FoodSheet from './FoodSheet';
import FoodSuggestions from './FoodSuggestions';

/** The blank line at the end of the list. Searching has a screen of its own, so the page never moves. */
export default function FoodComposer({ date, today }: { date: string; today: FoodEntry[] }) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const close = useCallback((added?: boolean) => {
    setOpen(false);
    // The line just written may have pushed this one under the totals.
    if (added) requestAnimationFrame(() => row.current?.scrollIntoView({ block: 'nearest' }));
  }, []);
  return (
    <div ref={row} data-tour="cal-food" className="scroll-mb-52 scroll-mt-20">
      <button className="ruled w-full text-left text-muted" aria-label="Add food" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="gutter" aria-hidden><Plus size={16} /></span>
        <span className="px-3">Search a dish, e.g. rice</span>
      </button>
      {open && <FoodSearch date={date} today={today} onClose={close} />}
    </div>
  );
}

/** Find the dish, then set how much of it. */
function FoodSearch({ date, today, onClose }: { date: string; today: FoodEntry[]; onClose: (added?: boolean) => void }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState<{ text: string; food: Food | null } | null>(null);
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const entries = useRows('food_entries');
  const own = useMemo(() => ownFoods(entries), [entries]);
  const recent = useMemo(() => recentDishes(own), [own]);
  // The letters show at once; the list follows when there is time.
  const typed = useDeferredValue(text.trim() ? parseLine(text).name : '');
  const { foods, corrected, searching } = useSuggestions(typed, own);

  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    input.current!.focus();
    // iOS lays its keyboard over the page instead of shrinking it.
    const view = window.visualViewport;
    const fit = () => d.style.setProperty('--room', `${view!.height}px`);
    view?.addEventListener('resize', fit);
    return () => { view?.removeEventListener('resize', fit); d.close(); };
  }, []);

  const write = (t: string) => { setText(t); setActive(-1); dialog.current?.querySelector('[data-list]')?.scrollTo(0, 0); };
  const now = useRef(text);
  now.current = text;
  // Steady, so a key press doesn't draw the whole list again.
  const pick = useCallback((food: Food | null, line = now.current.trim()) => setChosen({ text: line, food }), []);
  const submit = () => {
    const name = text.trim() && parseLine(text).name;
    if (!name) return;
    if (active >= 0 && foods[active]) return pick(foods[active]);
    // Only a dish with every typed word is taken as meant; otherwise the sheet asks.
    pick(exactFood(name, own) ?? (foods[0] && isConfident(name, foods[0]) ? foods[0] : null));
  };

  return (
    <dialog ref={dialog} aria-label="Search food" className="full"
      onCancel={e => { if (e.target !== dialog.current) return; e.preventDefault(); onClose(); }}
      onMouseDown={e => { if (e.target === dialog.current) onClose(); }}>
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
        <form className="flex shrink-0 items-center border-b border-line px-1" onSubmit={e => { e.preventDefault(); submit(); }}>
          <button type="button" className="icon-btn" aria-label="Close search" onClick={() => onClose()}><ArrowLeft size={21} /></button>
          <input
            ref={input} value={text} maxLength={200}
            placeholder="Search a dish, e.g. 2 eggs"
            aria-label="Dish"
            role="combobox" aria-expanded={foods.length > 0} aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next"
            onChange={e => write(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'ArrowDown' && foods.length) { e.preventDefault(); setActive(i => Math.min(i + 1, foods.length - 1)); }
              else if (e.key === 'ArrowUp' && foods.length) { e.preventDefault(); setActive(i => Math.max(i - 1, -1)); }
            }}
            className="quiet h-14 min-w-0 flex-1 bg-transparent px-1 text-[17px] outline-none"
          />
          <span className="flex h-11 w-11 shrink-0 items-center justify-center text-muted">
            {text ? <button type="button" className="icon-btn" aria-label="Clear" onPointerDown={e => e.preventDefault()} onClick={() => { write(''); input.current?.focus(); }}><X size={18} /></button>
              : <Search size={18} aria-hidden />}
          </span>
        </form>

        {/* As tall whatever is in it, so nothing jumps while results come in. */}
        <div data-list className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!text && recent.length > 0 && (
            <div className="px-4 py-3" aria-label="Recent dishes" role="group">
              <p className="mb-2 text-[13px] text-muted">Recent</p>
              <div className="flex flex-wrap gap-2">
                {recent.map(f => <button key={f.name} type="button" className="chip" onClick={() => pick(f, '')}>{f.name}</button>)}
              </div>
            </div>
          )}
          {typed && text && (
            <>
              <p className="flex min-h-[2.25rem] items-center gap-2 px-4 text-[13px] text-muted" role="status">
                {searching ? <><Loader2 size={14} className="motion-safe:animate-spin" aria-hidden />Searching…</>
                  : corrected && foods.length > 0 ? <span>Showing results for <button type="button" className="min-h-[32px] font-medium text-good" onClick={() => write(withName(text, corrected))}>{corrected}</button></span>
                  : foods.length ? 'Tap a dish, then set how much' : 'No match found'}
              </p>
              <div className="px-1"><FoodSuggestions id={listId} query={corrected ? `${typed} ${corrected}` : typed} foods={foods} active={active} onPick={pick} /></div>
              <button type="button" onClick={() => pick(null)} className="flex min-h-[52px] w-full items-center gap-2 border-t border-line px-4 text-left text-[15px] text-muted hover:text-ink">
                <PencilLine size={16} className="shrink-0" aria-hidden /><span className="min-w-0">Add “{typed}” with my own numbers</span>
              </button>
            </>
          )}
        </div>
      </div>
      {chosen && <FoodSheet date={date} today={today} text={chosen.text} food={chosen.food} onClose={() => { setChosen(null); input.current?.focus(); }} onDone={() => onClose(true)} />}
    </dialog>
  );
}
