import { api, HttpError } from './api.ts';
import {
  changePassphrase, createVault, isKeyBlob, replaceRecoveryKey,
  unlockWithPassphrase, unlockWithRecovery, type KeyBlob,
} from './crypto.ts';
import { importRows, whenSynced } from './store.ts';
import type { Row, TableName } from './types.ts';

/**
 * The account's data key, as the server keeps it: wrapped twice, once by the passphrase and
 * once by the recovery key. The server cannot unwrap it; only someone with one of the two can.
 */
export interface VaultInfo { key: KeyBlob | null; legacy: number }

export async function vaultInfo(): Promise<VaultInfo> {
  const res = await api<{ key: unknown; legacy: number }>('/vault');
  return { key: isKeyBlob(res.key) ? res.key : null, legacy: res.legacy };
}

/** First device: makes the key. Returns it with the recovery key to show once, not yet saved. */
export const prepareVault = (passphrase: string) => createVault(passphrase);

/** Saves the wrapped key. false: another device set one up first, so unlock with that instead. */
export async function saveVault(blob: KeyBlob): Promise<boolean> {
  try {
    await api('/vault/key', { body: { blob } });
    return true;
  } catch (err) {
    if (err instanceof HttpError && err.status === 409) return false;
    throw err;
  }
}

export async function unlock(blob: KeyBlob, secret: string, with_: 'passphrase' | 'recovery'): Promise<CryptoKey | null> {
  return with_ === 'passphrase' ? unlockWithPassphrase(blob, secret) : unlockWithRecovery(blob, secret);
}

const WRONG = 'That does not match. Check it and try again.';

/** proof: the current passphrase or the recovery key. */
export async function newPassphrase(proof: string, next: string): Promise<void> {
  const { key } = await vaultInfo();
  if (!key) throw new Error('Encryption is not set up yet.');
  const blob = await changePassphrase(key, proof, next);
  if (!blob) throw new Error(WRONG);
  await api('/vault/key', { body: { blob, replace: true } });
}

/** Makes a recovery key and retires the old one. Returns the key to show once. */
export async function newRecovery(passphrase: string): Promise<string> {
  const { key } = await vaultInfo();
  if (!key) throw new Error('Encryption is not set up yet.');
  const out = await replaceRecoveryKey(key, passphrase);
  if (!out) throw new Error(WRONG);
  await api('/vault/key', { body: { blob: out.blob, replace: true } });
  return out.recoveryKey;
}

interface LegacyPage { cursor: number; more: boolean; rows: Partial<Record<TableName, Row[]>> }

let moving = false;
/**
 * Rows saved before encryption are still plain on the server. Pull them, let the store seal
 * and send them, and once every one has its sealed copy ask the server to delete the plain
 * ones. The server checks that itself (409 if any is missing), so a failure here only means
 * trying again on the next start.
 */
export async function finishLegacy(): Promise<void> {
  if (moving) return;
  moving = true;
  try {
    const { legacy } = await vaultInfo();
    if (!legacy) return;
    let since = 0;
    for (;;) {
      const page = await api<LegacyPage>(`/vault/legacy?since=${since}`);
      importRows(page.rows);
      since = page.cursor;
      if (!page.more) break;
    }
    if (!(await whenSynced())) return;
    await api('/vault/legacy/erase', { body: {} });
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 409)) console.error('[vault] moving earlier data', err);
  } finally {
    moving = false;
  }
}
