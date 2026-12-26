'use client';

import { useId, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  exactFood, gramsFor, inUnit, isWeight, lineText, MEASURE_CHOICES, mergePortions, ownFoods, parseLine, sameDish, startAmount, weighsIn, type Amount, type Food,
} from '@/lib/foodLine';
import { useSuggestions } from '@/lib/foodSearch';
import { completed } from '@/lib/foodDetails';
import { ensurePage } from '@/lib/notes';
import { scale } from '@/lib/nutrition';
import { insert, remove, restore, update, useRows } from '@/lib/store';
import { showToast } from '@/lib/ui';
import type { FoodEntry, Macros } from '@/lib/types';
import FoodSuggestions from './FoodSuggestions';
import { Select } from './Pickers';
import { Choices, Field, NumberField, Sheet } from './ui';

const EMPTY: Macros = { cal: NaN, protein: NaN, carbs: NaN, fat: NaN, fibre: null, sat: null };
const NOT_YET = { foodName: null, grams: null, per100: null, calories: null, protein: null, carbs: null, fat: null, fibre: null, sat: null, status: 'pending' as const };
const PORTIONS = { fine: [50, 100, 150, 200, 250], oz: [1, 2, 4, 6, 8], other: [0.5, 1, 2, 3, 4] };

const toMacros = (per100: Macros, grams: number): Macros => {
  const s = scale(per100, grams);
  return { cal: s.calories, protein: s.protein, carbs: s.carbs, fat: s.fat, fibre: s.fibre, sat: s.sat };
};

/** `onDone`: the line was written, as against the sheet being put away. */
type Props = { onClose: () => void; onDone?: () => void } & (
  | { entry: FoodEntry }
  /** A new line: what was typed, and the dish picked for it, if any. */
  | { date: string; today: FoodEntry[]; text: string; food: Food | null }
);

/** Dish, quantity and nutrition of one line. Every number can be overruled by hand. */
export default function FoodSheet(props: Props) {
  const { onClose } = props;
  const entry = 'entry' in props ? props.entry : null;
  const entries = useRows('food_entries');
  const own = useMemo(() => ownFoods(entry ? entries.filter(e => e.id !== entry.id) : entries), [entries, entry]);

  const [start] = useState(() => {
    if ('entry' in props) {
      const p = parseLine(props.entry.text);
      const amount: Amount = { qty: p.qty, unit: p.unit ?? 'piece' };
      const e = props.entry;
      return {
        name: e.foodName ?? p.name, amount, per100: e.per100,
        grams: e.grams ?? gramsFor(p, exactFood(p.name, own) ?? {}),
        line: e.status === 'ok' ? { cal: e.calories ?? 0, protein: e.protein ?? 0, carbs: e.carbs ?? 0, fat: e.fat ?? 0, fibre: e.fibre, sat: e.sat } : EMPTY,
      };
    }
    const typed = parseLine(props.text).name;
    const amount = startAmount(props.text, props.food, weighsIn(own));
    const grams = gramsFor({ ...amount, name: '' }, props.food ?? {});
    const per100 = props.food && completed(props.food.name, props.food.per100);
    return {
      name: props.food?.name ?? typed.charAt(0).toUpperCase() + typed.slice(1), amount, grams,
      per100, line: per100 ? toMacros(per100, grams) : EMPTY,
    };
  });
  const [name, setName] = useState(start.name);
  const [food, setFood] = useState<Food | null>('food' in props ? props.food : null);
  const [amount, setAmount] = useState(start.amount);
  const [grams, setGrams] = useState(start.grams);
  const [per100, setPer100] = useState(start.per100);
  const [line, setLine] = useState<Macros>(start.line);
  const [searching, setSearching] = useState(!start.per100);
  const [error, setError] = useState<string | null>(null);
  const listId = useId();
  const { foods } = useSuggestions(searching ? name : '', own);

  const [each, setEach] = useState(start.amount.qty > 0 ? start.grams / start.amount.qty : 0);   // grams in one unit
  const weightOf = (unit: string, f: Food | null) => gramsFor({ qty: 10, unit, name: '' }, f ?? {}) / 10;

  const weigh = (g: number, p = per100) => { setGrams(g); if (p && g > 0) setLine(toMacros(p, g)); };
  const setQuantity = (next: Amount) => {
    // Same unit: keep the weight per piece already on the line, which may be the user's own.
    const one = next.unit === amount.unit ? each : weightOf(next.unit, food ?? exactFood(name, own));
    setAmount(next);
    setEach(one);
    setError(null);
    weigh(Math.round((next.qty || 0) * one * 100) / 100);
  };
  const use = (f: Food) => {
    const one = weightOf(amount.unit, f), per100 = completed(f.name, f.per100);
    setName(f.name); setFood(f); setPer100(per100); setEach(one); weigh(Math.round((amount.qty || 0) * one * 100) / 100, per100);
    setSearching(false); setError(null);
  };
  const setMacro = (k: keyof Macros, v: number) => {
    // Emptied, these two are unknown; the others are none. More or less fat keeps its make-up.
    const next = { ...line, [k]: (k === 'fibre' || k === 'sat') && Number.isNaN(v) ? null : v };
    if (k === 'fat' && line.sat != null && line.fat > 0) next.sat = Math.round((line.sat / line.fat) * (v || 0) * 100) / 100;
    setLine(next);
    setError(null);
    if (grams > 0) {
      const each = (n: number) => Math.round(((n || 0) / grams) * 100 * 1000) / 1000;
      setPer100({ cal: each(next.cal), protein: each(next.protein), carbs: each(next.carbs), fat: each(next.fat), fibre: next.fibre == null ? null : each(next.fibre), sat: next.sat == null ? null : each(next.sat) });
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const dish = name.trim().slice(0, 160);
    if (!dish) return setError('Enter the name of the dish.');
    if (!(amount.qty > 0) || !(grams > 0)) return setError('Enter a quantity.');
    if ((line.sat ?? 0) > (line.fat || 0) + 0.05) return setError('Saturated fat is part of the fat, so it can’t be more than it.');
    const text = lineText(amount, dish);
    const known = Number.isFinite(line.cal);
    const portion = { text, grams, per100, calories: line.cal, protein: line.protein || 0, carbs: line.carbs || 0, fat: line.fat || 0, fibre: line.fibre ?? null, sat: line.sat ?? null };

    if (entry) {
      update('food_entries', entry.id, known ? { ...portion, foodName: dish, status: 'ok' } : { ...NOT_YET, text });
    } else if ('date' in props) {
      const same = known ? sameDish(props.today, dish) : undefined;
      if (same) {
        const merged = mergePortions(same, portion, same.foodName ?? dish);
        const { text, grams, per100, calories, protein, carbs, fat, fibre, sat } = same;
        update('food_entries', same.id, merged);
        showToast(`Added to ${same.foodName ?? dish}: now ${merged.text.slice(0, merged.text.length - (same.foodName ?? dish).length).trim()}`,
          () => update('food_entries', same.id, { text, grams, per100, calories, protein, carbs, fat, fibre, sat }));
      } else {
        insert('food_entries', { noteId: ensurePage('calorie', props.date), ...(known ? { ...portion, foodName: dish, status: 'ok' as const } : { ...NOT_YET, text }) });
      }
    }
    (props.onDone ?? onClose)();
  };

  const weight = isWeight(amount.unit);
  const fine = amount.unit === 'g' || amount.unit === 'ml';
  const step = fine ? 10 : 0.5;
  const measure = amount.unit === 'g' || amount.unit === 'oz' ? amount.unit : 'other';
  // Changing the unit asks for the same food differently: the weight stays what it was.
  const setUnit = (unit: string) => setQuantity({ unit, qty: isWeight(unit) ? inUnit(grams > 0 ? grams : 100, unit) : weight ? 1 : amount.qty });
  const picked = !entry && !!('food' in props && props.food);
  return (
    <Sheet title={picked ? name : entry ? 'Edit food' : 'Add food'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {!picked && <Field label="Dish">
          <input className="field" value={name} maxLength={160} autoComplete="off" data-autofocus={entry ? undefined : ''}
            onChange={e => { setName(e.target.value); setSearching(true); setError(null); }} />
        </Field>}
        {searching && foods.length > 0 && (
          <div className="rise max-h-48 overflow-y-auto overscroll-contain rounded-xl border border-line">
            <FoodSuggestions id={listId} query={name} foods={foods} active={-1} onPick={use} />
          </div>
        )}

        <div>
          <p className="mb-1.5 text-sm text-muted">How much did you have?</p>
          <Choices label="Measure" value={measure} onChange={m => setUnit(m === 'other' ? 'piece' : m)}
            options={[{ value: 'g', label: 'Grams' }, { value: 'oz', label: 'Ounces' }, { value: 'other', label: 'Other' }]} />
          <div className="mt-2 flex gap-2">
            <div className="flex min-w-0 flex-1 items-center rounded-xl border border-line bg-raised focus-within:outline focus-within:outline-2 focus-within:outline-good">
              <button type="button" className="icon-btn" aria-label="Less" disabled={!(amount.qty > step)}
                onClick={() => setQuantity({ ...amount, qty: Math.max(step, amount.qty - step) })}><Minus size={17} /></button>
              <NumberField className="quiet h-14 w-full min-w-0 bg-transparent text-center !text-2xl font-medium tabular-nums outline-none" aria-label="Quantity" decimals={2}
                data-autofocus={picked ? '' : undefined}
                value={amount.qty} onChange={qty => setQuantity({ ...amount, qty })} />
              {measure !== 'other' && <span className="shrink-0 text-muted" aria-hidden>{amount.unit}</span>}
              <button type="button" className="icon-btn" aria-label="More" onClick={() => setQuantity({ ...amount, qty: (amount.qty || 0) + step })}><Plus size={17} /></button>
            </div>
            {measure === 'other' && (
              <Select className="!h-auto !w-[7.25rem] shrink-0" label="Unit" value={amount.unit} onChange={setUnit}
                options={[...new Set([...MEASURE_CHOICES, amount.unit])].map(u => ({ value: u, label: u }))} />
            )}
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {PORTIONS[fine ? 'fine' : amount.unit === 'oz' ? 'oz' : 'other'].map(q => (
              <button key={q} type="button" aria-pressed={q === amount.qty} onClick={() => setQuantity({ ...amount, qty: q })} className="chip justify-center !px-1">
                {q === 0.5 ? '½' : q}
              </button>
            ))}
          </div>
          {!weight && (
            <label className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
              Weighs, in grams
              <span className="w-28"><NumberField value={grams} aria-label="Weight in grams" onChange={g => { weigh(g); if (g > 0 && amount.qty > 0) setEach(g / amount.qty); }} /></span>
            </label>
          )}
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">
            {Number.isFinite(line.cal) ? 'Nutrition for this amount. Change any number; it is remembered.' : 'Nutrition for this amount. Leave it empty to have it looked up.'}
          </legend>
          <div className="grid grid-cols-4 gap-2">
            {([['cal', 'kcal', 'Calories (kcal)'], ['protein', 'Protein', 'Protein (g)'], ['carbs', 'Carbs', 'Carbs (g)'], ['fat', 'Fat', 'Fat (g)']] as const).map(([k, short, label]) => (
              <label key={k} className="block text-center">
                <NumberField className="field !px-1 text-center font-medium tabular-nums" aria-label={label} value={line[k]} placeholder="–" onChange={v => setMacro(k, v)} />
                <span className="mt-1 block text-[13px] text-muted">{short}</span>
              </label>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {([['fibre', 'Fibre', 'Fibre (g)'], ['sat', 'Saturated fat', 'Saturated fat (g)']] as const).map(([k, short, label]) => (
              <label key={k} className="block text-center">
                <NumberField className="field !px-1 text-center font-medium tabular-nums" aria-label={label} value={line[k] ?? NaN} placeholder="–" onChange={v => setMacro(k, v)} />
                <span className="mt-1 block text-[13px] leading-tight text-muted">{short}</span>
              </label>
            ))}
            <div className="text-center">
              <output aria-label="Unsaturated fat (g)" className="flex h-11 items-center justify-center font-medium tabular-nums">
                {line.sat == null || !Number.isFinite(line.fat) ? '–' : Math.max(0, Math.round((line.fat - line.sat) * 10) / 10)}
              </output>
              <span className="mt-1 block text-[13px] leading-tight text-muted">Unsaturated fat</span>
            </div>
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <div className="flex gap-3">
          {entry && (
            <button type="button" className="btn-soft text-bad" onClick={() => {
              remove('food_entries', entry.id);
              showToast(`${name} deleted`, () => restore('food_entries', entry.id));
              onClose();
            }}>Delete</button>
          )}
          <button className="btn-main flex-1">{entry ? 'Save' : 'Add'}</button>
        </div>
      </form>
    </Sheet>
  );
}
