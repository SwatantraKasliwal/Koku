import { z } from 'zod';

/**
 * Every synced table, in foreign-key order (parents first). This is the single
 * description of the wire format: `row` validates it, `columns` maps each field to
 * its database column and type.
 */

// Postgres text cannot hold NUL, and one pasted into a note would block its sync.
const text = (max: number) => z.string().max(max).transform(s => s.replace(/\0/g, ''));
const id = z.uuid().transform(s => s.toLowerCase());
const at = z.iso.datetime();
const amount = (max: number) => z.number().min(0).max(max);
const macros = { cal: amount(99_999), protein: amount(9_999), carbs: amount(9_999), fat: amount(9_999) };

const base = { id, createdAt: at, updatedAt: at, deletedAt: at.nullable() };
const baseColumns = {
  id:        ['id', 'uuid'],
  createdAt: ['created_at', 'timestamptz'],
  updatedAt: ['updated_at', 'timestamptz'],
  deletedAt: ['deleted_at', 'timestamptz'],
} as const;

type ColumnType = 'uuid' | 'text' | 'date' | 'timestamptz' | 'jsonb' | 'boolean' | 'integer' | 'numeric';
interface Table {
  row: z.ZodType<{ id: string }>;
  columns: Record<string, readonly [column: string, type: ColumnType]>;
}

export const TABLES = {
  notes: {
    row: z.object({
      ...base,
      type:    z.enum(['normal', 'calorie', 'money']),
      title:   text(300),
      content: text(200_000),
      date:    z.iso.date(),
      targets: z.object(macros).nullable(),
    }),
    columns: {
      ...baseColumns,
      type:    ['type', 'text'],
      title:   ['title', 'text'],
      content: ['content', 'text'],
      date:    ['note_date', 'date'],
      targets: ['targets', 'jsonb'],
    },
  },
  nutrition_profiles: {
    row: z.object({
      ...base,
      sex:            z.enum(['male', 'female']),
      age:            z.number().int().min(10).max(120),
      heightCm:       z.number().min(50).max(280),
      weightKg:       z.number().min(20).max(500),
      targetWeightKg: z.number().min(20).max(500),
      activityLevel:  z.number().min(1).max(2.5),
      trainingDays:   z.number().int().min(0).max(7),
      goal:           z.enum(['cut', 'maintain', 'bulk']),
      calTarget:      z.number().int().min(0).max(20_000),
      proteinTarget:  z.number().int().min(0).max(2_000),
      carbTarget:     z.number().int().min(0).max(5_000),
      fatTarget:      z.number().int().min(0).max(2_000),
    }),
    columns: {
      ...baseColumns,
      sex:            ['sex', 'text'],
      age:            ['age', 'integer'],
      heightCm:       ['height_cm', 'numeric'],
      weightKg:       ['weight_kg', 'numeric'],
      targetWeightKg: ['target_weight_kg', 'numeric'],
      activityLevel:  ['activity_level', 'numeric'],
      trainingDays:   ['training_days', 'integer'],
      goal:           ['goal', 'text'],
      calTarget:      ['cal_target', 'integer'],
      proteinTarget:  ['protein_target', 'integer'],
      carbTarget:     ['carb_target', 'integer'],
      fatTarget:      ['fat_target', 'integer'],
    },
  },
  money_sources: {
    row: z.object({
      ...base,
      kind:     z.enum(['income', 'account', 'card']),
      // Names only. Anything long enough to be a card or account number is refused.
      name:     text(60).refine(s => !/(\d[\s-]?){9,}/.test(s), 'must not be a card or account number'),
      archived: z.boolean(),
      // Cards only. An app from before these existed leaves them out.
      creditLimit: z.number().positive().max(999_999_999_999).nullable().default(null),
      billingDay:  z.number().int().min(1).max(31).nullable().default(null),
      renewalDay:  z.number().int().min(1).max(31).nullable().default(null),
    }),
    columns: {
      ...baseColumns,
      kind:     ['kind', 'text'],
      name:     ['name', 'text'],
      archived: ['archived', 'boolean'],
      creditLimit: ['credit_limit', 'numeric'],
      billingDay:  ['billing_day', 'integer'],
      renewalDay:  ['renewal_day', 'integer'],
    },
  },
  supplements: {
    row: z.object({
      ...base,
      name:      text(80),
      dose:      text(40),
      nutrition: z.object(macros).nullable(),
      startDate: z.iso.date(),
      endDate:   z.iso.date().nullable(),
    }),
    columns: {
      ...baseColumns,
      name:      ['name', 'text'],
      dose:      ['dose', 'text'],
      nutrition: ['nutrition', 'jsonb'],
      startDate: ['start_date', 'date'],
      endDate:   ['end_date', 'date'],
    },
  },
  supplement_logs: {
    row: z.object({
      ...base,
      supplementId: id,
      date:         z.iso.date(),
      dose:         text(40),
      nutrition:    z.object(macros).nullable(),
    }),
    columns: {
      ...baseColumns,
      supplementId: ['supplement_id', 'uuid'],
      date:         ['log_date', 'date'],
      dose:         ['dose', 'text'],
      nutrition:    ['nutrition', 'jsonb'],
    },
  },
  food_entries: {
    row: z.object({
      ...base,
      noteId:   id,
      text:     text(200),
      foodName: text(160).nullable(),
      grams:    amount(99_999).nullable(),
      per100:   z.object(macros).nullable(),
      calories: amount(99_999).nullable(),
      protein:  amount(9_999).nullable(),
      carbs:    amount(9_999).nullable(),
      fat:      amount(9_999).nullable(),
      status:   z.enum(['ok', 'pending', 'unknown']),
    }),
    columns: {
      ...baseColumns,
      noteId:   ['note_id', 'uuid'],
      text:     ['text', 'text'],
      foodName: ['food_name', 'text'],
      grams:    ['grams', 'numeric'],
      per100:   ['per100', 'jsonb'],
      calories: ['calories', 'numeric'],
      protein:  ['protein', 'numeric'],
      carbs:    ['carbs', 'numeric'],
      fat:      ['fat', 'numeric'],
      status:   ['status', 'text'],
    },
  },
  transactions: {
    row: z.object({
      ...base,
      noteId:      id,
      date:        z.iso.date(),
      amount:      z.number().positive().max(999_999_999_999),
      description: text(200),
      type:        z.enum(['income', 'expense', 'card_payment', 'lent', 'borrowed', 'got_back', 'paid_back']),
      sourceId:    id,
      cardId:      id.nullable(),
      // An app from before these existed leaves them out.
      intoId:      id.nullable().default(null),
      person:      text(60).nullable().default(null),
      fromNoteId:  id.nullable().default(null),
    }),
    columns: {
      ...baseColumns,
      noteId:      ['note_id', 'uuid'],
      date:        ['tx_date', 'date'],
      amount:      ['amount', 'numeric'],
      description: ['description', 'text'],
      type:        ['type', 'text'],
      sourceId:    ['source_id', 'uuid'],
      cardId:      ['card_id', 'uuid'],
      intoId:      ['into_id', 'uuid'],
      person:      ['person', 'text'],
      fromNoteId:  ['from_note_id', 'uuid'],
    },
  },
  day_marks: {
    row: z.object({ ...base, tracker: z.enum(['calorie', 'money']), date: z.iso.date(), answer: z.enum(['none', 'forgot']) }),
    columns: { ...baseColumns, tracker: ['tracker', 'text'], date: ['mark_date', 'date'], answer: ['answer', 'text'] },
  },
  weight_logs: {
    row: z.object({ ...base, date: z.iso.date(), weightKg: z.number().min(20).max(500) }),
    columns: { ...baseColumns, date: ['log_date', 'date'], weightKg: ['weight_kg', 'numeric'] },
  },
  habits: {
    row: z.object({
      ...base,
      name:        text(80).refine(s => s.trim() !== '', 'must not be empty'),
      description: text(300),
      category:    z.enum(['fitness', 'health', 'learning', 'productivity', 'growth', 'finance', 'other']),
      startDate:   z.iso.date(),
      link:        z.enum(['food', 'money', 'weight', 'supplements']).nullable(),
    }),
    columns: {
      ...baseColumns,
      name:        ['name', 'text'],
      description: ['description', 'text'],
      category:    ['category', 'text'],
      startDate:   ['start_date', 'date'],
      link:        ['link', 'text'],
    },
  },
  habit_goals: {
    row: z.object({
      ...base,
      habitId:   id,
      // A Monday: the goal holds from that week on.
      weekStart: z.iso.date().refine(d => new Date(`${d}T12:00:00Z`).getUTCDay() === 1, 'must be a Monday'),
      target:    z.number().int().min(1).max(7),
      weekdays:  z.number().int().min(0).max(127),
    }),
    columns: {
      ...baseColumns,
      habitId:   ['habit_id', 'uuid'],
      weekStart: ['week_start', 'date'],
      target:    ['target', 'integer'],
      weekdays:  ['weekdays', 'integer'],
    },
  },
  habit_states: {
    row: z.object({ ...base, habitId: id, date: z.iso.date(), status: z.enum(['active', 'paused', 'archived']) }),
    columns: { ...baseColumns, habitId: ['habit_id', 'uuid'], date: ['state_date', 'date'], status: ['status', 'text'] },
  },
  habit_logs: {
    row: z.object({ ...base, habitId: id, date: z.iso.date(), status: z.enum(['done', 'rest']) }),
    columns: { ...baseColumns, habitId: ['habit_id', 'uuid'], date: ['log_date', 'date'], status: ['status', 'text'] },
  },
} satisfies Record<string, Table>;

export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

export const MAX_ROWS_PER_TABLE = 200;
const rows = <T extends TableName>(t: T) =>
  z.array(TABLES[t].row).max(MAX_ROWS_PER_TABLE).optional() as z.ZodOptional<z.ZodArray<z.ZodType<{ id: string }>>>;

export const SyncRequest = z.object({
  since: z.number().int().min(0),
  changes: z.strictObject(
    Object.fromEntries(TABLE_NAMES.map(t => [t, rows(t)])) as Record<TableName, ReturnType<typeof rows>>
  ),
});
export type SyncRequest = z.infer<typeof SyncRequest>;

// ─── SQL, built once from the constants above (never from request data) ──────

const entries = (t: TableName) =>
  Object.entries(TABLES[t].columns) as [string, readonly [string, ColumnType]][];

/** $1 = user id, $2 = JSON array of rows. Last write wins; a stale row is skipped. */
export const upsertSql = (t: TableName): string => {
  const cols = entries(t);
  // A device whose clock runs ahead must not out-rank every later edit.
  const value = (field: string) => field === 'updatedAt'
    ? `LEAST(x."updatedAt", date_trunc('milliseconds', clock_timestamp()))`
    : `x."${field}"`;
  return `
    INSERT INTO notepad.${t} AS t (user_id, ${cols.map(([, [c]]) => c).join(', ')}, rev)
    SELECT $1::uuid, ${cols.map(([f]) => value(f)).join(', ')}, nextval('notepad.rev_seq')
    FROM jsonb_to_recordset($2::jsonb) AS x(${cols.map(([f, [, type]]) => `"${f}" ${type}`).join(', ')})
    ON CONFLICT (user_id, id) DO UPDATE SET
      ${cols.filter(([f]) => f !== 'id' && f !== 'createdAt').map(([, [c]]) => `${c} = EXCLUDED.${c}`).join(', ')},
      rev = EXCLUDED.rev
    WHERE t.updated_at <= EXCLUDED.updated_at`;
};

/** $1 = user id, $2 = cursor, $3 = limit, $4 = ids to return whatever their rev. */
export const changedSql = (t: TableName): string => {
  const select = entries(t).map(([f, [c, type]]) => {
    const out =
      type === 'timestamptz' ? `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
      : type === 'date'      ? `to_char(${c}, 'YYYY-MM-DD')`
      : type === 'uuid'      ? `${c}::text`
      : type === 'numeric'   ? `${c}::float8`
      : c;
    return `${out} AS "${f}"`;
  });
  return `
    (SELECT ${select.join(', ')}, rev::float8 AS rev FROM notepad.${t}
     WHERE user_id = $1::uuid AND rev > $2::bigint ORDER BY rev LIMIT $3::int)
    UNION
    (SELECT ${select.join(', ')}, rev::float8 AS rev FROM notepad.${t}
     WHERE user_id = $1::uuid AND id = ANY($4::uuid[]))
    ORDER BY rev`;
};
