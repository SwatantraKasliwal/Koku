'use client';

import { useState } from 'react';
import { dayMonth, today } from '@/lib/dates';
import { getRows, remove, restore, update } from '@/lib/store';
import { stopBefore } from '@/lib/supplements';
import { showToast } from '@/lib/ui';
import type { Macros, Supplement } from '@/lib/types';
import { Field, NumberField, Sheet } from './ui';

const EMPTY: Macros = { cal: NaN, protein: NaN, carbs: NaN, fat: NaN };

/** Changes and removal apply from the open day on. Days before it keep what was taken. */
export default function SupplementEditor({ supplement: s, date, onClose }: { supplement: Supplement; date: string; onClose: () => void }) {
  const [name, setName] = useState(s.name);
  const [dose, setDose] = useState(s.dose);
  const [n, setN] = useState<Macros>(s.nutrition ?? EMPTY);
  const [error, setError] = useState<string | null>(null);
  const from = date === today() ? 'today' : dayMonth(date);
  const logsFromHere = () => getRows('supplement_logs').filter(l => l.supplementId === s.id && l.date >= date);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const each = { cal: n.cal || 0, protein: n.protein || 0, carbs: n.carbs || 0, fat: n.fat || 0, fibre: n.fibre || 0, sat: n.sat ?? null };
    if ((each.sat ?? 0) > each.fat + 0.05) { setError('Saturated fat is part of the fat, so it can’t be more than it.'); return; }
    const nutrition = Object.values(each).some(v => v) ? each : null;
    update('supplements', s.id, { name: name.trim(), dose: dose.trim(), nutrition });
    for (const l of logsFromHere()) update('supplement_logs', l.id, { dose: dose.trim(), nutrition });
    onClose();
  };
  const stop = () => {
    const before = s.endDate;
    const logs = logsFromHere();
    update('supplements', s.id, { endDate: stopBefore(date) });
    for (const l of logs) remove('supplement_logs', l.id);
    showToast(`${s.name} removed from ${from} on`, () => {
      update('supplements', s.id, { endDate: before });
      for (const l of logs) restore('supplement_logs', l.id);
    });
    onClose();
  };

  return (
    <Sheet title="Edit supplement" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-muted">On every day since {dayMonth(s.startDate)}. Changes count from {from} on.</p>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label="Name"><input className="field" required value={name} maxLength={80} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Dose"><input className="field" value={dose} maxLength={40} placeholder="5 g" onChange={e => setDose(e.target.value)} /></Field>
        </div>
        <fieldset>
          <legend className="pb-2 text-sm text-muted">Nutrition in one dose, if it has any. Counted on the days it is taken.</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['cal', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'], ['fibre', 'Fibre (g)'], ['sat', 'Saturated fat (g)']] as const).map(([k, label]) => (
              <Field key={k} label={label}><NumberField value={n[k] ?? NaN} onChange={v => { setN(x => ({ ...x, [k]: Number.isNaN(v) ? (k === 'sat' ? null : NaN) : v })); setError(null); }} /></Field>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <div className="flex gap-3">
          <button type="button" className="btn-soft text-bad" onClick={stop}>Remove</button>
          <button className="btn-main flex-1">Save</button>
        </div>
      </form>
    </Sheet>
  );
}
