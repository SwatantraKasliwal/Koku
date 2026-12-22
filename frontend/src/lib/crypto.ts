// End-to-end encryption. Everything a user writes is encrypted on their own device before it
// is sent; the server stores and relays ciphertext it has no key for.
//
//   data key      random AES-256-GCM key, one per user, made on the first device. Never leaves
//                 a device unencrypted. Kept on each device as a non-extractable CryptoKey.
//   passphrase    chosen by the user. PBKDF2-SHA-256 turns it into a key that wraps the data key.
//   recovery key  160 random bits shown once, written down by the user. Wraps the data key too.
//   key blob      the two wrapped copies and their salts: all the server holds. Useless without
//                 the passphrase or the recovery key.
//   row           JSON → deflate → AES-GCM with a fresh 96-bit IV. The table and id are
//                 authenticated with it, so a row can't be moved into another row's place.
//
// Only WebCrypto: the same code runs in browsers and in Node's tests.

const subtle = () => globalThis.crypto.subtle;
const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

// ─── Bytes ⇄ text ───────────────────────────────────────────────────────────

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

// ─── Recovery key ───────────────────────────────────────────────────────────

/** Crockford's base 32: no I, L, O or U, so it can be read back off paper. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 160 random bits as 32 characters in groups of four: "7KQ2-…". */
export function newRecoveryKey(): string {
  const bytes = random(20);
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return out.match(/.{4}/g)!.join('-');
}

/** As typed: any case, spaces or dashes, and O/I/L read as 0/1/1. null if it can't be one. */
export function normalizeRecoveryKey(text: string): string | null {
  const s = text.toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== 32 || [...s].some(c => !ALPHABET.includes(c))) return null;
  return s.match(/.{4}/g)!.join('-');
}

// ─── The key blob ───────────────────────────────────────────────────────────

/** Rounds for a passphrase (OWASP's figure for PBKDF2-SHA-256), and for the random recovery key. */
export const PASSPHRASE_ROUNDS = 600_000;
const RECOVERY_ROUNDS = 100_000;
const WRAP_AAD = utf8.encode('koku data key v1');

interface Wrapped { salt: string; rounds: number; key: string }
export interface KeyBlob { v: 1; passphrase: Wrapped; recovery: Wrapped }

export function isKeyBlob(x: unknown): x is KeyBlob {
  const w = (y: unknown) => !!y && typeof y === 'object'
    && typeof (y as Wrapped).salt === 'string' && typeof (y as Wrapped).key === 'string' && Number.isInteger((y as Wrapped).rounds);
  return !!x && typeof x === 'object' && (x as KeyBlob).v === 1 && w((x as KeyBlob).passphrase) && w((x as KeyBlob).recovery);
}

async function wrappingKey(secret: string, salt: Uint8Array<ArrayBuffer>, rounds: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', utf8.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function wrap(raw: Uint8Array<ArrayBuffer>, secret: string, rounds: number): Promise<Wrapped> {
  const salt = random(16), iv = random(12);
  const kek = await wrappingKey(secret, salt, rounds);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: WRAP_AAD }, kek, raw));
  return { salt: toBase64(salt), rounds, key: toBase64(join(iv, ct)) };
}

/** The data key's raw bytes, or null when the secret is wrong (GCM refuses it). */
async function unwrap(w: Wrapped, secret: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const kek = await wrappingKey(secret, fromBase64(w.salt), w.rounds);
  const all = fromBase64(w.key);
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: WRAP_AAD }, kek, all.subarray(12)));
  } catch {
    return null;
  }
}

/** The key rows are encrypted with. Not extractable: script on the page can use it, never copy it out. */
const dataKey = (raw: Uint8Array<ArrayBuffer>) => subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

/** The first device: a new data key, wrapped by the passphrase and by a new recovery key. */
export async function createVault(passphrase: string, rounds = PASSPHRASE_ROUNDS) {
  const raw = random(32);
  const recoveryKey = newRecoveryKey();
  const blob: KeyBlob = { v: 1, passphrase: await wrap(raw, passphrase, rounds), recovery: await wrap(raw, recoveryKey, RECOVERY_ROUNDS) };
  const key = await dataKey(raw);
  raw.fill(0);
  return { key, blob, recoveryKey };
}

/** Another device, or after signing in again. null = wrong passphrase. */
export async function unlockWithPassphrase(blob: KeyBlob, passphrase: string): Promise<CryptoKey | null> {
  const raw = await unwrap(blob.passphrase, passphrase);
  if (!raw) return null;
  const key = await dataKey(raw);
  raw.fill(0);
  return key;
}

/** null = not the recovery key. */
export async function unlockWithRecovery(blob: KeyBlob, recoveryKey: string): Promise<CryptoKey | null> {
  const code = normalizeRecoveryKey(recoveryKey);
  const raw = code && await unwrap(blob.recovery, code);
  if (!raw) return null;
  const key = await dataKey(raw);
  raw.fill(0);
  return key;
}

/**
 * A new passphrase for the same data key, proven by the current passphrase or the recovery
 * key. Nothing written has to be encrypted again. null = the proof is wrong.
 */
export async function changePassphrase(blob: KeyBlob, proof: string, next: string, rounds = PASSPHRASE_ROUNDS): Promise<KeyBlob | null> {
  const code = normalizeRecoveryKey(proof);
  const raw = (await unwrap(blob.passphrase, proof)) ?? (code ? await unwrap(blob.recovery, code) : null);
  if (!raw) return null;
  const out: KeyBlob = { ...blob, passphrase: await wrap(raw, next, rounds) };
  raw.fill(0);
  return out;
}

/** A new recovery key, replacing the old one, proven by the passphrase. null = wrong passphrase. */
export async function replaceRecoveryKey(blob: KeyBlob, passphrase: string) {
  const raw = await unwrap(blob.passphrase, passphrase);
  if (!raw) return null;
  const recoveryKey = newRecoveryKey();
  const out: KeyBlob = { ...blob, recovery: await wrap(raw, recoveryKey, RECOVERY_ROUNDS) };
  raw.fill(0);
  return { blob: out, recoveryKey };
}

/** What a passphrase must be: long enough to stand up to a guessing machine for years. */
export function passphraseProblem(p: string): string | null {
  if (p.length < 10) return 'Use at least 10 characters. A few words with spaces is easy to remember.';
  if (new Set(p).size < 5) return 'Use more different characters.';
  return null;
}

// ─── Rows ───────────────────────────────────────────────────────────────────

/** A row as the server sees it: where it goes, when it changed, and ciphertext. */
export interface SealedRow { t: string; id: string; updatedAt: string; deletedAt: string | null; data: string }

const PLAIN = 0, DEFLATE = 1;
const rowAad = (format: number, table: string, id: string) => utf8.encode(`koku row v1/${format}/${table}/${id}`);

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
const canCompress = () => typeof CompressionStream === 'function';

export async function sealRow(key: CryptoKey, table: string, row: { id: string; updatedAt: string; deletedAt: string | null }): Promise<SealedRow> {
  const plain = utf8.encode(JSON.stringify(row));
  const format = canCompress() && plain.length > 256 ? DEFLATE : PLAIN;
  const body = format === DEFLATE ? await pipe(plain, new CompressionStream('deflate-raw')) : plain;
  const iv = random(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: rowAad(format, table, row.id) }, key, body));
  return { t: table, id: row.id, updatedAt: row.updatedAt, deletedAt: row.deletedAt, data: toBase64(join(new Uint8Array([format]), iv, ct)) };
}

/**
 * The row, with the server's clock and tombstone (the server orders edits by them). Throws if
 * the ciphertext was changed, belongs to another row, or was made with another key.
 */
export async function openRow<T extends { id: string; updatedAt: string; deletedAt: string | null }>(key: CryptoKey, sealed: SealedRow): Promise<T> {
  const all = fromBase64(sealed.data);
  const format = all[0];
  if (format !== PLAIN && format !== DEFLATE) throw new Error('Unknown row format');
  const body = new Uint8Array(await subtle().decrypt(
    { name: 'AES-GCM', iv: all.subarray(1, 13), additionalData: rowAad(format, sealed.t, sealed.id) }, key, all.subarray(13)));
  const plain = format === DEFLATE ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  const row = JSON.parse(fromUtf8.decode(plain)) as T;
  if (row.id !== sealed.id) throw new Error('Row id does not match');
  return { ...row, updatedAt: sealed.updatedAt, deletedAt: sealed.deletedAt };
}
