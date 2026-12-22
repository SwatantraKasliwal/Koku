import { prisma } from '../db/client';
import { sync } from '../sync/sync.service';
import { TABLE_NAMES } from '../sync/tables';

/**
 * Moving to end-to-end encryption. Each user's rows from before it sit in the plain tables of
 * migrations 001–010 until their own device, holding their key, copies them into the vault.
 * The server can't do it for them: it has no key.
 *
 *   1. the device pulls its plain rows (`pull`, the old sync with nothing pushed)
 *   2. it seals them and pushes them to the vault with everything else
 *   3. it asks for the plain copy to be erased (`erase`), which happens only once every
 *      plain row has a vault row of the same table and id
 */

/** Plain rows still held for a user: 0 once erased, or for someone who began encrypted. */
export async function legacyCount(userId: string): Promise<number> {
  const parts = [...TABLE_NAMES, 'supplement_entries'].map(t => `(SELECT count(*) FROM notepad.${t} WHERE user_id = $1::uuid)`);
  const [row] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT (${parts.join(' + ')})::int AS n`, userId);
  return row.n;
}

/** One page of the plain rows, in the old wire format, with its cursor. */
export const pull = (userId: string, since: number) => sync(userId, { since, changes: {} });

/** Children before parents, so no foreign key is ever left pointing at nothing. */
const ERASE_ORDER = [
  'food_entries', 'transactions', 'supplement_logs', 'supplement_entries', 'habit_logs', 'habit_goals', 'habit_states',
  'day_marks', 'weight_logs', 'notes', 'money_sources', 'supplements', 'habits', 'nutrition_profiles',
];

/** Deletes the user's plain rows, but only if every one has its sealed copy. Returns what was missing otherwise. */
export async function erase(userId: string): Promise<{ erased: boolean; missing: Record<string, number> }> {
  return prisma.$transaction(async tx => {
    // The same lock as sync: no push can land halfway through the check.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
    const gaps: Record<string, number> = {};
    for (const t of TABLE_NAMES) {
      const [row] = await tx.$queryRawUnsafe<{ n: number }[]>(`
        SELECT count(*)::int AS n FROM notepad.${t} l
        WHERE l.user_id = $1::uuid
          AND NOT EXISTS (SELECT 1 FROM notepad.vault v WHERE v.user_id = $1::uuid AND v.tbl = $2 AND v.id = l.id)`, userId, t);
      if (row.n) gaps[t] = row.n;
    }
    if (Object.keys(gaps).length) return { erased: false, missing: gaps };
    for (const t of ERASE_ORDER) await tx.$executeRawUnsafe(`DELETE FROM notepad.${t} WHERE user_id = $1::uuid`, userId);
    return { erased: true, missing: {} };
  }, { maxWait: 10_000, timeout: 30_000 });
}
