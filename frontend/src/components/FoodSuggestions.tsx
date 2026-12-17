'use client';

import { memo, useEffect, useRef } from 'react';
import { History } from 'lucide-react';
import { highlight, type Food } from '@/lib/foodLine';

/** Dishes that match what was typed, with the matched letters marked and figures per 100 g. */
export default memo(function FoodSuggestions({ id, query, foods, active, onPick }: {
  id: string; query: string; foods: Food[]; active: number; onPick: (f: Food) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);
  return (
    <ul ref={list} id={id} role="listbox" aria-label="Matching dishes">
      {foods.map((f, i) => (
        <li
          key={f.name} id={`${id}-${i}`} role="option" aria-selected={i === active}
          // Keep the keyboard up: a tap must not blur the line being written.
          onPointerDown={e => e.preventDefault()}
          onClick={() => onPick(f)}
          className={`flex min-h-[50px] cursor-pointer items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 ${i === active ? 'bg-raised' : 'hover:bg-raised'}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-snug">
              {highlight(f.name, query).map((p, n) => (p.hit ? <mark key={n} className="bg-transparent font-semibold text-good">{p.text}</mark> : <span key={n}>{p.text}</span>))}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-muted">
              {f.from === 'yours' && <span className="inline-flex items-center gap-1 rounded-full bg-good-soft px-1.5 font-medium text-good"><History size={10} aria-hidden />Yours</span>}
              {f.alias && <span>{f.alias}</span>}
              <span>Protein {Math.round(f.per100.protein * 10) / 10}</span><span>Carbs {Math.round(f.per100.carbs * 10) / 10}</span><span>Fat {Math.round(f.per100.fat * 10) / 10}</span>
            </span>
          </span>
          <span className="shrink-0 text-right leading-tight">
            <span className="block text-[15px] font-medium tabular-nums">{Math.round(f.per100.cal)}</span>
            <span className="block text-[11px] text-muted">kcal/100 g</span>
          </span>
        </li>
      ))}
    </ul>
  );
});
