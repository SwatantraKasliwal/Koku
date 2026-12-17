'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Loader2, PencilLine, Plus, X } from 'lucide-react';
import { exactFood, isConfident, ownFoods, parseLine, recentDishes, withName, type Food } from '@/lib/foodLine';
import { useSuggestions } from '@/lib/foodSearch';
import { useRows } from '@/lib/store';
import type { FoodEntry } from '@/lib/types';
import FoodSheet from './FoodSheet';
import FoodSuggestions from './FoodSuggestions';

/** The blank line at the end of the list: find the dish, then set how much of it. */
export default function FoodComposer({ date, today }: { date: string; today: FoodEntry[] }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const [chosen, setChosen] = useState<{ text: string; food: Food | null } | null>(null);
  const [focused, setFocused] = useState(false);
  const listId = useId();
  const row = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const entries = useRows('food_entries');
  const own = useMemo(() => ownFoods(entries), [entries]);
  const recent = useMemo(() => recentDishes(own), [own]);
  const typed = text.trim() ? parseLine(text).name : '';
  const { foods, corrected, searching } = useSuggestions(typed, own);

  // Bring the matches into view when they'd fall below the screen.
  useEffect(() => {
    const el = row.current;
    if (el && foods.length && el.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({ block: 'start' });
  }, [foods.length]);

  const pick = (food: Food | null, line = text.trim()) => setChosen({ text: line, food });
  const submit = () => {
    if (!typed) return;
    if (active >= 0 && foods[active]) return pick(foods[active]);
    // Only a dish with every typed word is taken as meant; otherwise the sheet asks.
    pick(exactFood(typed, own) ?? (foods[0] && isConfident(typed, foods[0]) ? foods[0] : null));
  };
  const closed = () => {
    setChosen(null); setText(''); setActive(-1);
    requestAnimationFrame(() => row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };

  return (
    <div ref={row} data-matching={text.trim() ? '' : undefined} className="scroll-mb-48 scroll-mt-16">
      <form className="ruled writing" onSubmit={e => { e.preventDefault(); submit(); }}>
        <span className="gutter" aria-hidden>{searching ? <Loader2 size={16} className="motion-safe:animate-spin" /> : <Plus size={16} />}</span>
        <input
          ref={input} value={text} maxLength={200}
          placeholder="Search a dish, e.g. rice"
          aria-label="Add food"
          role="combobox" aria-expanded={foods.length > 0} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next"
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onChange={e => { setText(e.target.value); setActive(-1); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' && foods.length) { e.preventDefault(); setActive(i => Math.min(i + 1, foods.length - 1)); }
            else if (e.key === 'ArrowUp' && foods.length) { e.preventDefault(); setActive(i => Math.max(i - 1, -1)); }
            else if (e.key === 'Escape') { setText(''); setActive(-1); }
          }}
          className="quiet h-12 min-w-0 flex-1 bg-transparent px-3 outline-none"
        />
        {text && <button type="button" className="icon-btn" aria-label="Clear" onPointerDown={e => e.preventDefault()} onClick={() => { setText(''); setActive(-1); input.current?.focus(); }}><X size={17} /></button>}
      </form>

      <div style={{ paddingLeft: 'calc(var(--gutter) + 1px)' }}>
        {!text && recent.length > 0 && (focused || today.length === 0) && (
          <div className="rise flex flex-wrap items-center gap-1.5 px-3 py-3" aria-label="Recent dishes" role="group">
            {recent.map(f => (
              <button key={f.name} type="button" className="chip" onPointerDown={e => e.preventDefault()} onClick={() => pick(f, '')}>{f.name}</button>
            ))}
          </div>
        )}
        {typed && (
          <>
            {corrected && foods.length > 0 && (
              <p className="px-3 pt-2 text-[13px] text-muted">Showing results for <button type="button" className="min-h-[32px] font-medium text-good" onClick={() => setText(withName(text, corrected))}>{corrected}</button></p>
            )}
            <FoodSuggestions id={listId} query={corrected ? `${typed} ${corrected}` : typed} foods={foods} active={active} onPick={f => pick(f)} />
            {searching && foods.length === 0 && <div aria-hidden className="space-y-2 px-3 py-3"><div className="skeleton h-4 w-2/3" /><div className="skeleton h-3 w-1/3" /></div>}
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => pick(null)} className="flex min-h-[48px] w-full items-center gap-2 px-3 text-left text-[15px] text-muted hover:text-ink">
              <PencilLine size={16} className="shrink-0" aria-hidden /><span className="min-w-0">Add “{typed}” with my own numbers</span>
            </button>
          </>
        )}
      </div>
      {chosen && <FoodSheet date={date} today={today} text={chosen.text} food={chosen.food} onClose={closed} />}
    </div>
  );
}
