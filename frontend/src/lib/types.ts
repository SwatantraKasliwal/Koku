// Rows as they travel to /api/sync and sit in IndexedDB. Mirrors backend/src/sync/tables.ts.

export interface Row {
  id: string;
  createdAt: string;         // ISO, always UTC with milliseconds: compares as a string
  updatedAt: string;
  deletedAt: string | null;
}

export interface Macros {
  cal: number; protein: number; carbs: number; fat: number;
  /** Grams. Missing or null: not known, which is not the same as none. What is not saturated is counted as unsaturated. */
  fibre?: number | null;
  sat?: number | null;
}

export type NoteType = 'normal' | 'calorie' | 'money';

export interface Note extends Row {
  type: NoteType;
  title: string;
  content: string;
  date: string;              // YYYY-MM-DD. calorie: the page's day. money: first of its month
  targets: Macros | null;    // calorie pages keep the targets they were written under
}

export type Sex = 'male' | 'female';
export type Goal = 'cut' | 'maintain' | 'bulk';

export interface BodyDetails {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activityLevel: number;
  trainingDays: number;
  goal: Goal;
}

export interface NutritionProfile extends Row, BodyDetails {
  calTarget: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
}

/** Due every day from startDate on, until endDate if it was stopped. */
export interface Supplement extends Row {
  name: string;
  dose: string;
  nutrition: Macros | null;  // of one dose, when it has any
  startDate: string;
  endDate: string | null;
}

/** One day a supplement was taken, with the dose as it was that day. */
export interface SupplementLog extends Row {
  supplementId: string;
  date: string;
  dose: string;
  nutrition: Macros | null;
}

export interface WeightLog extends Row {
  date: string;
  weightKg: number;
}

/** What a day without entries means. See consistency.ts. */
export interface DayMark extends Row {
  tracker: 'calorie' | 'money';
  date: string;
  answer: 'none' | 'forgot';
}

/** ok: counted. pending: waiting for a lookup. unknown: looked up, needs the user. */
export type FoodStatus = 'ok' | 'pending' | 'unknown';

export interface FoodEntry extends Row {
  noteId: string;
  text: string;
  foodName: string | null;
  grams: number | null;
  per100: Macros | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fibre?: number | null;     // both from 2.2.0 on; see foodDetails.ts for lines without them
  sat?: number | null;
  status: FoodStatus;
}

export type SourceKind = 'income' | 'account' | 'card';

export interface MoneySource extends Row {
  kind: SourceKind;
  name: string;
  archived: boolean;
  creditLimit: number | null;   // cards only
  renewalDay: number | null;    // cards only: day of the month the limit renews
  billingDay: number | null;    // cards only: day of the month the bill comes
}

/** Money that will come back, or has to go back: neither income nor expense. */
export type LoanKind = 'lent' | 'borrowed' | 'got_back' | 'paid_back';
export type TransactionType = 'income' | 'expense' | 'card_payment' | LoanKind;

export interface Transaction extends Row {
  noteId: string;
  date: string;
  amount: number;
  description: string;
  type: TransactionType;
  sourceId: string;
  cardId: string | null;     // only for card_payment: the card whose bill was paid
  intoId?: string | null;    // only for income: the account it went to, or the card it was paid back to
  person?: string | null;     // only for loans: who it was lent to or borrowed from
  fromNoteId?: string | null; // the written note it was recorded from
}

export type HabitCategory = 'fitness' | 'health' | 'learning' | 'productivity' | 'growth' | 'finance' | 'other';
/** Another part of the app that can show a habit was done. See habits.ts. */
export type HabitLink = 'food' | 'money' | 'weight' | 'supplements';
export type HabitStatus = 'active' | 'paused' | 'archived';

/** Something done again and again. Its goal and status are dated rows of their own, so the past keeps its own. */
export interface Habit extends Row {
  name: string;
  description: string;
  category: HabitCategory;
  startDate: string;
  link: HabitLink | null;
}

/** The weekly goal from weekStart (a Monday) on. weekdays: bit 0 = Monday … bit 6 = Sunday; 0 = any days. */
export interface HabitGoal extends Row {
  habitId: string;
  weekStart: string;
  target: number;
  weekdays: number;
}

/** A habit's status from `date` on. */
export interface HabitState extends Row {
  habitId: string;
  date: string;
  status: HabitStatus;
}

/** done: counted. rest: left out on purpose, never counted as missed. */
export interface HabitLog extends Row {
  habitId: string;
  date: string;
  status: 'done' | 'rest';
}

export interface Tables {
  notes: Note;
  nutrition_profiles: NutritionProfile;
  money_sources: MoneySource;
  supplements: Supplement;
  supplement_logs: SupplementLog;
  food_entries: FoodEntry;
  transactions: Transaction;
  weight_logs: WeightLog;
  day_marks: DayMark;
  habits: Habit;
  habit_goals: HabitGoal;
  habit_states: HabitState;
  habit_logs: HabitLog;
}
export type TableName = keyof Tables;

/** Parents before children: the order changes are sent in. */
export const TABLE_NAMES: TableName[] = [
  'notes', 'nutrition_profiles', 'money_sources', 'supplements', 'supplement_logs',
  'food_entries', 'transactions', 'weight_logs', 'day_marks',
  'habits', 'habit_goals', 'habit_states', 'habit_logs',
];

export interface User { id: string; email: string; name: string | null }
