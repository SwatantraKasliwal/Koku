import { prisma } from '../db/client';
import { SyncRequest, TABLE_NAMES, TableName, upsertSql, changedSql } from './tables';

const PAGE = 2000;

type Row = { id: string; rev: number } & Record<string, unknown>;

export interface SyncResponse {
  cursor: number;
  /** True when there is more to pull: call again with the new cursor. */
  more: boolean;
  rows: Partial<Record<TableName, Omit<Row, 'rev'>[]>>;
}

/** Push then pull, atomically. Sending the same changes twice is harmless. */
export async function sync(userId: string, req: SyncRequest): Promise<SyncResponse> {
  return prisma.$transaction(async tx => {
    // One sync per user at a time. Without it, a transaction that took an earlier
    // rev could commit after another device had already read past it, and that
    // device would never see the row.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;

    const pushed = new Map<TableName, string[]>();
    for (const table of TABLE_NAMES) {
      const rows = new Map((req.changes[table] ?? []).map(r => [r.id, r]));
      if (rows.size === 0) continue;
      await tx.$executeRawUnsafe(upsertSql(table), userId, JSON.stringify([...rows.values()]));
      pushed.set(table, [...rows.keys()]);
    }

    const found = new Map<TableName, Row[]>();
    let cursor = req.since;
    let cutoff = Infinity;
    for (const table of TABLE_NAMES) {
      // Pushed ids always come back, so a client whose edit lost gets the winner.
      const rows = await tx.$queryRawUnsafe<Row[]>(
        changedSql(table), userId, req.since, PAGE, pushed.get(table) ?? []
      );
      const fresh = rows.filter(r => r.rev > req.since);
      if (fresh.length >= PAGE) cutoff = Math.min(cutoff, fresh[PAGE - 1].rev);
      if (fresh.length) cursor = Math.max(cursor, fresh[fresh.length - 1].rev);
      found.set(table, rows);
    }
    // A full page in one table: stop everywhere at that point and continue from it.
    const more = cutoff !== Infinity;
    if (more) cursor = cutoff;

    const rows: SyncResponse['rows'] = {};
    for (const [table, list] of found) {
      const ids = new Set(pushed.get(table));
      const out = list.filter(r => r.rev <= cursor || ids.has(r.id));
      if (out.length) rows[table] = out.map(({ rev: _rev, ...row }) => row);
    }
    return { cursor, more, rows };
  }, { maxWait: 10_000, timeout: 20_000 });
}

/** Postgres class 22 (bad value) and 23 (constraint): retrying will not help. */
export function isBadData(err: unknown): boolean {
  const code = (err as { meta?: { driverAdapterError?: { cause?: { originalCode?: string } } } })
    ?.meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === 'string' && /^2[23]/.test(code);
}
