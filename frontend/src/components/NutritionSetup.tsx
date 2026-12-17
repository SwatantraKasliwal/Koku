'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { today } from '@/lib/dates';
import { ACTIVITY_LEVELS, activityIndex, bodyError, computePlan } from '@/lib/nutrition';
import { targetsOf } from '@/lib/notes';
import { getRows, insert, update } from '@/lib/store';
import type { BodyDetails, NutritionProfile } from '@/lib/types';
import { Select } from './Pickers';
import { Choices, Field, NumberField } from './ui';

const START: BodyDetails = {
  sex: 'male', age: NaN, heightCm: NaN, weightKg: NaN, targetWeightKg: NaN, activityLevel: 1.375, trainingDays: 3, goal: 'maintain',
};

/** The calorie questions. First time: the whole page. Later: edited from Settings. */
export default function NutritionSetup({ userId, profile, onDone }: { userId: string; profile?: NutritionProfile; onDone?: () => void }) {
  const [form, setForm] = useState<BodyDetails>(profile ?? START);
  const [fromThali, setFromThali] = useState(false);
  const [tried, setTried] = useState(false);
  const touched = useRef(false);
  const set = (patch: Partial<BodyDetails>) => { touched.current = true; setForm(f => ({ ...f, ...patch })); };

  // Already answered in Thali? Start from those answers.
  useEffect(() => {
    if (profile) return;
    const ctrl = new AbortController();
    api<Omit<BodyDetails, 'targetWeightKg' | 'trainingDays'> | null>('/thali-profile', { signal: ctrl.signal })
      .then(t => {
        if (!t || touched.current) return;
        setForm(f => ({ ...f, ...t, activityLevel: ACTIVITY_LEVELS[activityIndex(t.activityLevel)].value }));
        setFromThali(true);
      })
      .catch(() => {});   // only a head start: the form works without it
    return () => ctrl.abort();
  }, [profile]);

  const details: BodyDetails = form.goal === 'maintain' ? { ...form, targetWeightKg: form.weightKg } : form;
  const error = bodyError(details);
  const plan = error ? null : computePlan(details);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) { setTried(true); return; }
    const { sex, age, heightCm, weightKg, targetWeightKg, activityLevel, trainingDays, goal } = details;
    const saved = insert('nutrition_profiles', {
      sex, age, heightCm, weightKg, targetWeightKg, activityLevel, trainingDays, goal,
      calTarget: plan.cal, proteinTarget: plan.protein, carbTarget: plan.carbs, fatTarget: plan.fat,
    }, userId);
    // Pages from today on follow the new targets; past days keep what applied then.
    for (const n of getRows('notes')) {
      if (n.type === 'calorie' && n.date >= today()) update('notes', n.id, { targets: targetsOf(saved) });
    }
    onDone?.();
  };

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      {!profile && (
        <div>
          <h1 className="text-2xl font-medium">Set your daily targets</h1>
          <p className="mt-1 text-muted">
            {fromThali ? 'Filled in from your Thali profile. Check it and add what is missing.' : 'Asked once, then used on every calorie page.'}
          </p>
        </div>
      )}
      <Choices label="Goal" value={form.goal} onChange={goal => set({ goal })} options={[
        { value: 'cut', label: 'Lose weight' }, { value: 'maintain', label: 'Maintain' }, { value: 'bulk', label: 'Gain weight' },
      ]} />
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Field label="Age"><NumberField decimals={0} value={form.age} onChange={age => set({ age })} /></Field>
        <div>
          <span className="mb-1 block text-sm text-muted">Gender</span>
          <Choices label="Gender" value={form.sex} onChange={sex => set({ sex })} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        </div>
        <Field label="Height (cm)"><NumberField value={form.heightCm} onChange={heightCm => set({ heightCm })} /></Field>
        <Field label="Current weight (kg)"><NumberField value={form.weightKg} onChange={weightKg => set({ weightKg })} /></Field>
        {form.goal !== 'maintain' && (
          <Field label="Target weight (kg)"><NumberField value={form.targetWeightKg} onChange={targetWeightKg => set({ targetWeightKg })} /></Field>
        )}
      </div>
      <Field group label="Activity level, including exercise">
        <Select label="Daily activity" value={form.activityLevel} options={ACTIVITY_LEVELS} onChange={activityLevel => set({ activityLevel })} />
      </Field>
      <div>
        <span className="mb-1 block text-sm text-muted">Training days a week</span>
        <Choices label="Training days a week" value={form.trainingDays} onChange={trainingDays => set({ trainingDays })}
          options={[0, 1, 2, 3, 4, 5, 6, 7].map(n => ({ value: n, label: String(n) }))} />
        <p className="mt-1 text-sm text-muted">Raises your protein target. Calories already follow your activity level.</p>
      </div>

      <div className="card p-4" aria-live="polite">
        {plan ? (
          <>
            <p className="text-sm text-muted">Your daily targets</p>
            <p className="text-2xl font-medium tabular-nums">{plan.cal.toLocaleString('en-IN')} kcal</p>
            <p className="tabular-nums">Protein {plan.protein} g · Carbs {plan.carbs} g · Fat {plan.fat} g</p>
            {plan.weeks && <p className="mt-1 text-sm text-muted">About {plan.weeks} {plan.weeks === 1 ? 'week' : 'weeks'} to {form.targetWeightKg} kg at this pace.</p>}
            {plan.floored && <p className="mt-1 text-sm text-muted">Held at the lowest intake advised without a doctor’s supervision.</p>}
          </>
        ) : (
          <p className={tried ? 'text-bad' : 'text-muted'}>{tried ? error : 'Your targets appear here once the details are filled in.'}</p>
        )}
      </div>
      <button className="btn-main w-full">{profile ? 'Save targets' : 'Save and open the page'}</button>
    </form>
  );
}
