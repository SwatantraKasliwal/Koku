import { z } from 'zod';
import { prisma } from '../db/client';
import { TABLE_NAMES } from '../sync/tables';

/**
 * The encrypted store. Rows arrive sealed by the user's device (frontend/src/lib/crypto.ts);
 * the server can't read them and doesn't try. It keeps the latest edit of each row and hands
 * back everything changed since a device's cursor, exactly as the plain sync did.
 */

// ─── Wire format ────────────────────────────────────────────────────────────

const at = z.iso.datetime();
/** Base64, at most ~1.5 MB of it: a full 200 000-character note, compressed and sealed, fits. */
const sealed = z.string().max(1_500_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'must be base64');

export const SealedRow = z.object({
  t:         z.enum(TABLE_NAMES as [string, ...string[]]),
  id:        z.uuid().transform(s => s.toLowerCase()),
  updatedAt: at,
  deletedAt: at.nullable(),
  data:      sealed,
});
export type SealedRow = z.infer<typeof SealedRow>;

export const MAX_ROWS = 200;
export const VaultSyncRequest = z.strictObject({
  since: z.number().int().min(0),
  rows:  z.array(SealedRow).max(MAX_ROWS),
});
export type VaultSyncRequest = z.infer<typeof VaultSyncRequest>;

/** The wrapped data key. Its fields are checked by shape only: the server can't open it. */
const b64 = z.string().max(200).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const Wrapped = z.strictObject({ salt: b64, rounds: z.number().int().min(10_000).max(10_000_000), key: b64 });
export const KeyBlob = z.strictObject({ v: z.literal(1), passphrase: Wrapped, recovery: Wrapped });
export type KeyBlob = z.infer<typeof KeyBlob>;

// ─── The key blob ───────────────────────────────────────────────────────────

export async function getKey(userId: string): Promise<KeyBlob | null> {
  const rows = await prisma.$queryRaw<{ blob: KeyBlob }[]>`SELECT blob FROM notepad.vault_keys WHERE user_id = ${userId}::uuid`;
  return rows[0]?.blob ?? null;
}

/**
 * Stores the first key blob. `replace` swaps it for one wrapping the same data key under a new
 * passphrase or recovery key. Two devices setting up at once: the second is refused (false) and
 * unlocks with the first one's passphrase instead.
 */
export async function putKey(userId: string, blob: KeyBlob, replace: boolean): Promise<boolean> {
  const json = JSON.stringify(blob);
  const n = replace
    ? await prisma.$executeRaw`UPDATE notepad.vault_keys SET blob = ${json}::jsonb, updated_at = now() WHERE user_id = ${userId}::uuid`
    : await prisma.$executeRaw`INSERT INTO notepad.vault_keys (user_id, blob) VALUES (${userId}::uuid, ${json}::jsonb) ON CONFLICT (user_id) DO NOTHING`;
  return n === 1;
}

// ─── Sync ───────────────────────────────────────────────────────────────────

const PAGE = 500;

export interface VaultSyncResponse {
  cursor: number;
  /** True when there is more to pull: call again with the new cursor. */
  more: boolean;
  rows: SealedRow[];
}

type Found = SealedRow & { rev: number };
const COLUMNS = `tbl AS t, id::text AS id,
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "updatedAt",
  to_char(deleted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "deletedAt",
  data, rev::float8 AS rev`;

/** Push then pull, atomically. Sending the same rows twice is harmless. */
export async function vaultSync(userId: string, req: VaultSyncRequest): Promise<VaultSyncResponse> {
  return prisma.$transaction(async tx => {
    // One sync per user at a time, so a rev taken earlier can never commit behind a reader.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;

    const rows = new Map(req.rows.map(r => [`${r.t}/${r.id}`, r]));
    if (rows.size) {
      // Last write wins; a device whose clock runs ahead must not out-rank every later edit.
      await tx.$executeRawUnsafe(`
        INSERT INTO notepad.vault AS v (user_id, tbl, id, updated_at, deleted_at, data, rev)
        SELECT $1::uuid, x.t, x.id, LEAST(x."updatedAt", date_trunc('milliseconds', clock_timestamp())), x."deletedAt", x.data, nextval('notepad.rev_seq')
        FROM jsonb_to_recordset($2::jsonb) AS x(t text, id uuid, "updatedAt" timestamptz, "deletedAt" timestamptz, data text)
        ON CONFLICT (user_id, tbl, id) DO UPDATE SET
          updated_at = EXCLUDED.updated_at, deleted_at = EXCLUDED.deleted_at, data = EXCLUDED.data, rev = EXCLUDED.rev
        WHERE v.updated_at <= EXCLUDED.updated_at`, userId, JSON.stringify([...rows.values()]));
    }

    // Rows just pushed always come back, so a device whose edit lost gets the winner.
    const found = await tx.$queryRawUnsafe<Found[]>(`
      (SELECT ${COLUMNS} FROM notepad.vault WHERE user_id = $1::uuid AND rev > $2::bigint ORDER BY rev LIMIT $3::int)
      UNION
      (SELECT ${COLUMNS} FROM notepad.vault WHERE user_id = $1::uuid AND (tbl || '/' || id::text) = ANY($4::text[]))
      ORDER BY rev`, userId, req.since, PAGE, [...rows.keys()]);

    const fresh = found.filter(r => r.rev > req.since);
    const more = fresh.length >= PAGE;
    const cursor = more ? fresh[PAGE - 1].rev : fresh.length ? fresh[fresh.length - 1].rev : req.since;
    return {
      cursor, more,
      rows: found.filter(r => r.rev <= cursor || rows.has(`${r.t}/${r.id}`)).map(({ rev: _rev, ...r }) => r),
    };
  }, { maxWait: 10_000, timeout: 20_000 });
}
