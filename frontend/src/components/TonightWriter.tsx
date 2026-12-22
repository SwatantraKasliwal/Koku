'use client';

import { useEffect, useState } from 'react';
import { today as todayIso } from '@/lib/dates';
import { useCalorieDays } from '@/lib/notes';
import { refreshPush } from '@/lib/push';
import { useRows } from '@/lib/store';
import { saveTonight, tonight } from '@/lib/tonight';
import { useConsistency } from './Consistency';
import { useHabitData } from './rhythmData';

/** Keeps tonight's reminder text ready on the device (see lib/tonight.ts). Renders nothing. */
export default function TonightWriter() {
  const [today, setToday] = useState(todayIso);
  const profile = useRows('nutrition_profiles')[0];
  const days = useCalorieDays();
  const food = useConsistency('calorie');
  const habits = useHabitData();

  // An app left open past midnight starts the new day.
  useEffect(() => {
    const t = setInterval(() => setToday(todayIso()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { void refreshPush(); }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      const msg = tonight({
        today,
        tracksFood: Boolean(profile) || food.written.size > 0,
        foodDone: food.written.has(today) || food.marks.get(today) === 'none',
        kcal: days.get(today)?.total.cal ?? 0,
        habits,
      });
      saveTonight(msg).catch(err => console.error('[tonight]', err));
    }, 1000);
    return () => clearTimeout(t);
  }, [today, profile, days, food, habits]);

  return null;
}
