import type { Row, TableName } from './types.ts';

// One IndexedDB database per user: the device's copy of the notebook.

export interface StoredRow { key: string; table: TableName; row: Row; dirty: boolean }

const name = (userId: string) => `notepad-${userId}`;

const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Storage write failed'));
});
const result = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function openDb(userId: string): Promise<IDBDatabase> {
  const req = indexedDB.open(name(userId), 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('rows', { keyPath: 'key' });
    req.result.createObjectStore('meta');
  };
  const db = await result(req);
  // Lets another tab delete the database on sign-out instead of hanging.
  db.onversionchange = () => db.close();
  return db;
}

/** `tables`: what this version of the app knows. One that learns a table starts over from
 *  cursor 0, because the version before it skipped that table's rows. */
export async function loadDb(db: IDBDatabase, tables: string) {
  const tx = db.transaction(['rows', 'meta']);
  const [rows, cursor, known] = await Promise.all([
    result(tx.objectStore('rows').getAll() as IDBRequest<StoredRow[]>),
    result(tx.objectStore('meta').get('cursor') as IDBRequest<number | undefined>),
    result(tx.objectStore('meta').get('tables') as IDBRequest<string | undefined>),
  ]);
  return { rows, cursor: cursor !== undefined && known !== tables ? 0 : cursor };
}

/** Rows and cursor land together, so a crash can't record a pull that wasn't saved. */
export function writeDb(db: IDBDatabase, rows: StoredRow[], tables: string, cursor?: number): Promise<void> {
  const tx = db.transaction(['rows', 'meta'], 'readwrite');
  const store = tx.objectStore('rows');
  for (const r of rows) store.put(r);
  if (cursor !== undefined) { tx.objectStore('meta').put(cursor, 'cursor'); tx.objectStore('meta').put(tables, 'tables'); }
  const finished = done(tx);
  // Commit without waiting for the put events, which a closing page never receives.
  tx.commit?.();
  return finished;
}

/** The user's data key on this device: a non-extractable CryptoKey, so it can be used, never read. */
export async function loadKey(userId: string): Promise<CryptoKey | null> {
  const db = await openDb(userId);
  try {
    const key = await result(db.transaction('meta').objectStore('meta').get('dataKey') as IDBRequest<CryptoKey | undefined>);
    return key ?? null;
  } finally { db.close(); }
}
export async function saveKey(userId: string, key: CryptoKey): Promise<void> {
  const db = await openDb(userId);
  try {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(key, 'dataKey');
    await done(tx);
  } finally { db.close(); }
}

export const deleteDb = (userId: string) => new Promise<void>(resolve => {
  const req = indexedDB.deleteDatabase(name(userId));
  req.onsuccess = req.onerror = req.onblocked = () => resolve();
});
