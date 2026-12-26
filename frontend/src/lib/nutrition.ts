import type { BodyDetails, FoodEntry, Macros, SupplementLog } from './types.ts';

// Calorie and macro targets: Thali's formula (frontend/src/lib/nutrition.ts), with
// training days added as a second signal for protein.
//   Mifflin-St Jeor BMR × activity, then a goal adjustment.

const round1 = (n: number) => Math.round(n * 10) / 10;

export const ACTIVITY_LEVELS = [
  { value: 1.2,   label: 'Mostly sitting' },
  { value: 1.375, label: 'Lightly active' },
  { value: 1.55,  label: 'Moderately active' },
  { value: 1.725, label: 'Very active' },
  { value: 1.9,   label: 'Extremely active' },
] as const;

const PROTEIN_PER_KG = [1.0, 1.2, 1.4, 1.6, 1.8];
const CUT_PROTEIN_BONUS = 0.4;
const GOAL_ADJUST = { cut: -450, maintain: 0, bulk: 350 } as const;
// A cut never goes below these without medical supervision.
const MIN_CUT_CAL = { male: 1500, female: 1200 } as const;
const KCAL_PER_KG = 7700;

/** Nearest canonical activity level (Thali stores a few imprecise legacy values). */
export function activityIndex(v: number): number {
  return ACTIVITY_LEVELS.reduce((best, l, i) =>
    Math.abs(l.value - v) < Math.abs(ACTIVITY_LEVELS[best].value - v) ? i : best, 0);
}

/**
 * Protein band implied by training days. Calories deliberately ignore training
 * days: the activity multiplier already includes exercise, so adding it again
 * would count it twice.
 */
function trainingIndex(days: number): number {
  return days >= 6 ? 4 : days >= 4 ? 3 : days >= 2 ? 2 : days >= 1 ? 1 : 0;
}

export interface Plan extends Macros {
  tdee: number;
  /** Weeks to the target weight at this intake, or null when it doesn't apply. */
  weeks: number | null;
  /** The cut was held at the safe minimum. */
  floored: boolean;
}

export function computePlan(b: BodyDetails): Plan {
  const bmr = 10 * b.weightKg + 6.25 * b.heightCm - 5 * b.age + (b.sex === 'male' ? 5 : -161);
  const tdee = bmr * b.activityLevel;
  const raw = tdee + GOAL_ADJUST[b.goal];
  const floor = b.goal === 'cut' ? Math.min(tdee, MIN_CUT_CAL[b.sex]) : 0;
  const cal = Math.round(Math.max(raw, floor) / 10) * 10;

  const band = Math.max(activityIndex(b.activityLevel), trainingIndex(b.trainingDays));
  const perKg = PROTEIN_PER_KG[band] + (b.goal === 'cut' ? CUT_PROTEIN_BONUS : 0);
  // Dosed on body weight capped at BMI 25: extra body fat adds nothing to the need.
  const basisKg = round1(Math.min(b.weightKg, 25 * (b.heightCm / 100) ** 2));
  const protein = Math.round(basisKg * round1(perKg));
  const fat = Math.round((cal * 0.27) / 9);
  const carbs = Math.max(0, Math.round((cal - protein * 4 - fat * 9) / 4));

  const toLose = b.weightKg - b.targetWeightKg;
  const dailyGap = tdee - cal;
  const weeks = b.goal !== 'maintain' && toLose * dailyGap > 0 && Math.abs(dailyGap) >= 50
    ? Math.max(1, Math.round((toLose * KCAL_PER_KG) / dailyGap / 7))
    : null;

  return { cal, protein, carbs, fat, tdee: Math.round(tdee), weeks, floored: raw < floor };
}

/** What is wrong with the details, as a sentence to show, or null. */
export function bodyError(b: BodyDetails): string | null {
  if (!(b.age >= 10 && b.age <= 120)) return 'Enter an age between 10 and 120.';
  if (!(b.heightCm >= 50 && b.heightCm <= 280)) return 'Enter a height between 50 and 280 cm.';
  if (!(b.weightKg >= 20 && b.weightKg <= 500)) return 'Enter a current weight between 20 and 500 kg.';
  if (b.goal === 'maintain') return null;
  if (!(b.targetWeightKg >= 20 && b.targetWeightKg <= 500)) return 'Enter a target weight between 20 and 500 kg.';
  if (b.goal === 'cut' && b.targetWeightKg >= b.weightKg) return 'To lose weight, the target must be below your current weight.';
  if (b.goal === 'bulk' && b.targetWeightKg <= b.weightKg) return 'To gain weight, the target must be above your current weight.';
  return null;
}

/** Nutrition for an amount of food, rounded to what the database keeps. */
export function scale(per100: Macros, grams: number) {
  const r = (n: number) => Math.round((n * grams) / 100 * 100) / 100;
  const known = (n?: number | null) => (n == null ? null : r(n));
  return { calories: r(per100.cal), protein: r(per100.protein), carbs: r(per100.carbs), fat: r(per100.fat), fibre: known(per100.fibre), sat: known(per100.sat) };
}

/** Fibre to reach, 14 g per 1000 kcal (US dietary guidelines); saturated fat to stay under, a tenth of the calories (WHO). */
export function finerTargets(t: Macros) {
  const sat = Math.round((t.cal * 0.1) / 9);
  return { fibre: Math.round((t.cal * 14) / 1000), sat, unsat: Math.max(0, t.fat - sat) };
}

export interface DayTotal extends Macros {
  fibre: number;
  sat: number;
  unsat: number;
  /** Fat of dishes whose kinds of fat aren't known: in `fat`, in neither of the two. */
  unsplit: number;
}

/** A day's total: its food, plus the supplements taken that have calories of their own. */
export function sumDay(foods: FoodEntry[], taken: SupplementLog[] = []): DayTotal {
  const t = { cal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sat: 0, unsat: 0, unsplit: 0 };
  const finer = (fat: number, fibre?: number | null, sat?: number | null) => {
    t.fibre += fibre ?? 0;
    if (sat == null) { t.unsplit += fat; return; }
    t.sat += Math.min(sat, fat);
    t.unsat += Math.max(0, fat - sat);
  };
  for (const e of foods) {
    t.cal += e.calories ?? 0;
    t.protein += e.protein ?? 0;
    t.carbs += e.carbs ?? 0;
    t.fat += e.fat ?? 0;
    finer(e.fat ?? 0, e.fibre, e.sat);
  }
  for (const { nutrition: n } of taken) {
    if (!n) continue;
    t.cal += n.cal; t.protein += n.protein; t.carbs += n.carbs; t.fat += n.fat;
    finer(n.fat, n.fibre, n.sat);
  }
  return Object.fromEntries(Object.entries(t).map(([k, n]) => [k, Math.round(n)])) as unknown as DayTotal;
}
