import { useSyncExternalStore } from 'react';
import { api, HttpError } from './api.ts';
import { openRow, sealRow, type SealedRow } from './crypto.ts';
import { deleteDb, loadDb, openDb, writeDb, type StoredRow } from './idb.ts';
import { TABLE_NAMES, type Row, type TableName, type Tables } from './types.ts';

/**
 * The notebook, local first, end-to-end encrypted.
 *
 *   screen ⇄ memory → IndexedDB → seal → /api/vault/sync → open → other devices
 *
 * Rows are sealed with the user's data key just before they leave the device and opened as
 * they arrive (crypto.ts). The server only ever holds ciphertext.
 *
 * Every edit lands in memory and IndexedDB at once and is marked dirty; a background
 * loop sends dirty rows and pulls what changed elsewhere. Nothing on screen waits
 * for the network. Conflicts: the latest edit to a row wins.
 */

interface Entry { row: Row; dirty: boolean }

export type SyncState = 'synced' | 'syncing' | 'waiting' | 'offline' | 'error' | 'signed-out';
export interface Status {
  state: SyncState;
  /** Changes not yet on the server. */
  pending: number;
  /** Changes the server refused; kept on this device. */
  rejected: number;
  /** This device has completed a first pull, so an absent row is truly absent. */
  loaded: boolean;
  /** The browser refused to store data on this device. */
  storageFailed: boolean;
}

const BATCH_ROWS = 150;
const BATCH_BYTES = 3_000_000;    // sealed, base64: the server accepts 4 MB
const SYNC_DELAY = 1_000;
const POLL_EVERY = 60_000;

const emptyTables = () =>
  Object.fromEntries(TABLE_NAMES.map(t => [t, new Map<string, Entry>()])) as Record<TableName, Map<string, Entry>>;

let userId: string | null = null;
let dataKey: CryptoKey | null = null;
let db: IDBDatabase | null = null;
let channel: BroadcastChannel | null = null;
let tables = emptyTables();
/** Sealed rows have a rev sequence of their own: a device from before encryption starts over from 0. */
const KNOWN = `sealed1:${TABLE_NAMES.join()}`;
let cursor: number | undefined;
/** key → updatedAt of a version the server refused; resent only once edited again. */
const rejected = new Map<string, string>();

// ─── Subscriptions ──────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
const snapshots = new Map<TableName, Row[]>();
let status: Status = { state: 'waiting', pending: 0, rejected: 0, loaded: false, storageFailed: false };

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const notify = () => listeners.forEach(fn => fn());

function snapshot<T extends TableName>(table: T): Tables[T][] {
  let s = snapshots.get(table);
  if (!s) {
    s = [...tables[table].values()].map(e => e.row).filter(r => !r.deletedAt)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    snapshots.set(table, s);
  }
  return s as unknown as Tables[T][];
}

const NOTHING: never[] = [];
/** Live rows of a table, oldest first. */
export function useRows<T extends TableName>(table: T): Tables[T][] {
  return useSyncExternalStore(subscribe, () => snapshot(table), () => NOTHING);
}
export const getRows = snapshot;

const serverStatus = status;
export const useStatus = () => useSyncExternalStore(subscribe, () => status, () => serverStatus);

const isRejected = (table: TableName, e: Entry) => rejected.get(`${table}/${e.row.id}`) === e.row.updatedAt;

function setStatus(patch: Partial<Status>) {
  let pending = 0, refused = 0;
  for (const t of TABLE_NAMES) for (const e of tables[t].values()) {
    if (e.dirty) { if (isRejected(t, e)) refused++; else pending++; }
  }
  status = { ...status, pending, rejected: refused, loaded: cursor !== undefined, ...patch };
  notify();
}

// ─── Saving on this device ──────────────────────────────────────────────────

let unsaved = new Map<string, StoredRow>();
let unsavedCursor: number | undefined;
let flushQueued = false;

/** No delay: closing the app right after an edit must not lose it. Batches one tick's edits. */
function queueFlush() {
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => { void flush(); });
}

/** Write everything held in memory to IndexedDB now. */
export async function flush(): Promise<void> {
  flushQueued = false;
  if (!db || (unsaved.size === 0 && unsavedCursor === undefined)) return;
  const rows = [...unsaved.values()];
  const c = unsavedCursor;
  unsaved = new Map();
  unsavedCursor = undefined;
  try {
    await writeDb(db, rows, KNOWN, c);
    if (status.storageFailed) setStatus({ storageFailed: false });
  } catch (err) {
    console.error('[store] could not save on this device', err);
    // Keep them queued (unless edited since), and say so: until the next sync,
    // memory is the only copy.
    for (const r of rows) if (!unsaved.has(r.key)) unsaved.set(r.key, r);
    unsavedCursor ??= c;
    setStatus({ storageFailed: true });
  }
}

function setEntry(table: TableName, entry: Entry) {
  tables[table].set(entry.row.id, entry);
  snapshots.delete(table);
  const key = `${table}/${entry.row.id}`;
  unsaved.set(key, { key, table, ...entry });
  queueFlush();
}

// ─── Editing ────────────────────────────────────────────────────────────────

type Fields<T extends TableName> = Omit<Tables[T], keyof Row>;

/** Strictly later than the version it replaces, even if this device's clock is behind. */
const nextStamp = (prev?: string) =>
  new Date(Math.max(Date.now(), prev ? Date.parse(prev) + 1 : 0)).toISOString();

function commit(table: TableName, row: Row) {
  setEntry(table, { row, dirty: true });
  channel?.postMessage([{ table, row, dirty: true }]);
  setStatus(status.state === 'synced' ? { state: 'waiting' } : {});
  schedule(SYNC_DELAY);
}

let lastCreated = 0;
export function insert<T extends TableName>(table: T, fields: Fields<T>, id: string = crypto.randomUUID()): Tables[T] {
  // Rows added in the same millisecond must still keep their order on the page.
  lastCreated = Math.max(Date.now(), lastCreated + 1);
  const existing = tables[table].get(id)?.row;
  const row = {
    ...fields, id, deletedAt: null,
    createdAt: existing?.createdAt ?? new Date(lastCreated).toISOString(),
    updatedAt: nextStamp(existing?.updatedAt),
  } as unknown as Tables[T];
  commit(table, row);
  return row;
}

export function update<T extends TableName>(table: T, id: string, patch: Partial<Fields<T>>) {
  const e = tables[table].get(id);
  if (e) commit(table, { ...e.row, ...patch, updatedAt: nextStamp(e.row.updatedAt) });
}

function setDeleted(table: TableName, id: string, deleted: boolean) {
  const e = tables[table].get(id);
  if (!e) return;
  const updatedAt = nextStamp(e.row.updatedAt);
  commit(table, { ...e.row, updatedAt, deletedAt: deleted ? updatedAt : null });
}
export const remove = (table: TableName, id: string) => setDeleted(table, id, true);
export const restore = (table: TableName, id: string) => setDeleted(table, id, false);

// ─── Syncing ────────────────────────────────────────────────────────────────

interface SyncResponse { cursor: number; more: boolean; rows: Partial<Record<TableName, Row[]>> }
interface SealedResponse { cursor: number; more: boolean; rows: SealedRow[] }

let syncTimer: ReturnType<typeof setTimeout> | undefined;
let syncDue = 0;
let running = false;
let again = false;
let failures = 0;
let onSignedOut = () => {};
let onErased = () => {};

function schedule(delay: number) {
  const due = Date.now() + delay;
  // While typing, keep the earlier deadline instead of pushing it back for ever.
  if (syncTimer && syncDue <= due) return;
  clearTimeout(syncTimer);
  syncDue = due;
  syncTimer = setTimeout(() => { syncTimer = undefined; void syncNow(); }, delay);
}

interface Batch { rows: SealedRow[]; sent: Map<string, string>; full: boolean }

/** The next dirty rows, sealed. */
async function nextBatch(key: CryptoKey, maxRows: number): Promise<Batch> {
  const rows: SealedRow[] = [];
  const sent = new Map<string, string>();
  let bytes = 0;
  // Parents first, so cutting a batch short never sends a line before its page.
  for (const table of TABLE_NAMES) {
    for (const e of [...tables[table].values()]) {
      if (!e.dirty || isRejected(table, e)) continue;
      if (sent.size >= maxRows) return { rows, sent, full: true };
      const sealed = await sealRow(key, table, e.row);
      bytes += sealed.data.length + 200;
      if (sent.size > 0 && bytes > BATCH_BYTES) return { rows, sent, full: true };
      rows.push(sealed);
      sent.set(`${table}/${e.row.id}`, e.row.updatedAt);
    }
  }
  return { rows, sent, full: false };
}

const KNOWN_TABLES = new Set<string>(TABLE_NAMES);

/** Opens what arrived. A row that won't open (altered, or sealed with another key) is left out. */
async function openAll(key: CryptoKey, res: SealedResponse): Promise<SyncResponse> {
  const rows: SyncResponse['rows'] = {};
  for (const s of res.rows) {
    if (!KNOWN_TABLES.has(s.t)) continue;
    try {
      (rows[s.t as TableName] ??= []).push(await openRow(key, s));
    } catch (err) {
      console.error('[sync] a row could not be opened', s.t, s.id, err);
    }
  }
  return { cursor: res.cursor, more: res.more, rows };
}

/** Take the server's copy of a row, unless it was edited here in the meantime. */
function receive(res: SyncResponse, sent: Map<string, string>) {
  const out: { table: TableName; row: Row; dirty: boolean }[] = [];
  for (const table of TABLE_NAMES) {
    for (const row of res.rows[table] ?? []) {
      const local = tables[table].get(row.id);
      if (local?.dirty && sent.get(`${table}/${row.id}`) !== local.row.updatedAt) continue;
      rejected.delete(`${table}/${row.id}`);
      setEntry(table, { row, dirty: false });
      out.push({ table, row, dirty: false });
    }
  }
  cursor = unsavedCursor = res.cursor;
  queueFlush();
  if (out.length) channel?.postMessage(out);
}

export async function syncNow(): Promise<void> {
  if (!userId || !dataKey || status.state === 'signed-out') return;
  if (running) { again = true; return; }
  if (!navigator.onLine) { setStatus({ state: 'offline' }); return; }
  running = true;
  const me = userId;
  const key = dataKey;
  let maxRows = BATCH_ROWS;
  setStatus({ state: 'syncing' });

  try {
    for (;;) {
      again = false;
      const batch = await nextBatch(key, maxRows);
      if (userId !== me) return;
      let res: SyncResponse;
      try {
        res = await openAll(key, await api<SealedResponse>('/vault/sync', { body: { since: cursor ?? 0, rows: batch.rows } }));
      } catch (err) {
        if (userId !== me) return;
        // The server refuses something in this batch. Halve it until the one bad
        // row is alone, set that aside, and let everything else through.
        if (err instanceof HttpError && (err.status === 422 || err.status === 413) && batch.sent.size > 0) {
          if (batch.sent.size === 1) {
            for (const [key, at] of batch.sent) rejected.set(key, at);
            console.error('[sync] change refused:', err.message, [...batch.sent.keys()]);
            maxRows = BATCH_ROWS;
          } else {
            maxRows = Math.ceil(batch.sent.size / 2);
          }
          continue;
        }
        throw err;
      }
      if (userId !== me) return;
      receive(res, batch.sent);
      if (!res.more && !batch.full && !again) break;
    }
    failures = 0;
    setStatus({ state: 'synced' });
    if (status.pending) schedule(SYNC_DELAY);
  } catch (err) {
    if (userId !== me) return;
    // 403 = the CSRF cookie is gone: the session can't be used either.
    if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
      setStatus({ state: 'signed-out' });
      onSignedOut();
      return;
    }
    // 409 = the account's key is gone from the server: the account was deleted.
    if (err instanceof HttpError && err.status === 409) {
      setStatus({ state: 'signed-out' });
      onErased();
      return;
    }
    failures++;
    setStatus({ state: navigator.onLine && err instanceof HttpError ? 'error' : 'offline' });
    schedule(Math.min(60_000, 3_000 * 2 ** Math.min(failures - 1, 5)));
  } finally {
    running = false;
  }
}

// ─── Opening and closing a user's notebook ──────────────────────────────────

const onOnline = () => { failures = 0; schedule(0); };
const onOffline = () => setStatus({ state: 'offline' });
const onVisibility = () => {
  if (document.visibilityState === 'hidden') { void flush(); void syncNow(); }
  else schedule(0);
};
const onPageHide = () => { void flush(); };
let poll: ReturnType<typeof setInterval> | undefined;

export async function openStore(id: string, signedOut: () => void, key: CryptoKey, erased: () => void = () => {}): Promise<void> {
  closeStore();
  userId = id;
  dataKey = key;
  onSignedOut = signedOut;
  onErased = erased;
  try {
    const opened = await openDb(id);
    if (userId !== id) { opened.close(); return; }
    const saved = await loadDb(opened, KNOWN);
    if (userId !== id) { opened.close(); return; }
    db = opened;
    cursor = saved.cursor;
    for (const { table, row, dirty } of saved.rows) tables[table]?.set(row.id, { row, dirty });
  } catch (err) {
    // Private mode or blocked storage: still usable online, from memory.
    console.error('[store] no storage on this device', err);
    status = { ...status, storageFailed: true };
  }
  snapshots.clear();

  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel(`notepad-${id}`);
    channel.onmessage = (e: MessageEvent<{ table: TableName; row: Row; dirty: boolean }[]>) => {
      for (const { table, row, dirty } of e.data) {
        const local = tables[table].get(row.id);
        if (local && (local.row.updatedAt > row.updatedAt) && local.dirty) continue;
        tables[table].set(row.id, { row, dirty });   // the sending tab already stored it
        snapshots.delete(table);
      }
      setStatus({});
    };
  }
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  poll = setInterval(() => { if (document.visibilityState === 'visible') schedule(0); }, POLL_EVERY);
  setStatus({ state: navigator.onLine ? 'waiting' : 'offline' });
  schedule(0);
}

export function closeStore() {
  void flush();
  clearTimeout(syncTimer);
  clearInterval(poll);
  syncTimer = undefined;
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
  window.removeEventListener('pagehide', onPageHide);
  document.removeEventListener('visibilitychange', onVisibility);
  channel?.close();
  channel = null;
  db?.close();                 // waits for writes already started
  db = null;
  userId = null;
  dataKey = null;
  tables = emptyTables();
  cursor = undefined;
  unsaved = new Map();
  unsavedCursor = undefined;
  rejected.clear();
  snapshots.clear();
  running = again = false;
  failures = 0;
  status = { state: 'waiting', pending: 0, rejected: 0, loaded: false, storageFailed: false };
  notify();
}

/**
 * Rows from before encryption, pulled from the server's plain copy. Each is marked to be
 * sealed and sent, unless this device holds a later edit of it, which is sent instead.
 */
export function importRows(rows: Partial<Record<TableName, Row[]>>) {
  let any = false;
  for (const table of TABLE_NAMES) {
    for (const row of rows[table] ?? []) {
      const local = tables[table].get(row.id);
      if (!local || local.row.updatedAt < row.updatedAt) setEntry(table, { row, dirty: true });
      else if (!local.dirty) setEntry(table, { row: local.row, dirty: true });
      any = true;
    }
  }
  if (any) { setStatus(status.state === 'synced' ? { state: 'waiting' } : {}); schedule(0); }
}

/** Resolves once every change on this device is on the server: true, or false if some were refused. */
export function whenSynced(): Promise<boolean> {
  return new Promise(resolve => {
    const check = () => {
      if (status.state === 'signed-out' || !userId) { listeners.delete(check); resolve(false); return; }
      if (status.state !== 'synced' || status.pending) return;
      listeners.delete(check);
      resolve(status.rejected === 0);
    };
    listeners.add(check);
    check();
  });
}

/** Sign-out: take this user's notebook off the device. */
export async function eraseStore(id: string) {
  closeStore();
  await deleteDb(id);
}
