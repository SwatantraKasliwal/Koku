import { Router } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { isBadData } from '../sync/sync.service';
import { erase, legacyCount, pull } from '../vault/legacy';
import { getKey, KeyBlob, putKey, vaultSync, VaultSyncRequest } from '../vault/vault.service';

// End-to-end encrypted storage. Every route answers for the signed-in user only.
//
//   GET  /api/vault                → { key: wrapped data key | null, legacy: plain rows still held }
//   POST /api/vault/key            { blob, replace? }  409 = a key exists already (unlock with it)
//   POST /api/vault/sync           { since, rows: sealed rows }  → { cursor, more, rows }
//   GET  /api/vault/legacy?since=N → one page of the plain rows from before, to be sealed
//   POST /api/vault/legacy/erase   → deletes them, 409 while any lacks its sealed copy

const router = Router();
router.use(authenticate);
const me = (req: unknown) => (req as AuthRequest).userId;
const refuse = (res: import('express').Response, error: z.ZodError) => {
  const issue = error.issues[0];
  return res.status(422).json({ error: `${issue.path.join('.')}: ${issue.message}` });
};

router.get('/', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const [key, legacy] = await Promise.all([getKey(me(req)), legacyCount(me(req))]);
    res.json({ key, legacy });
  } catch (err) {
    console.error('[vault]', err);
    res.status(503).json({ error: 'Could not reach your data right now' });
  }
});

const PutKey = z.strictObject({ blob: KeyBlob, replace: z.boolean().default(false) });
router.post('/key', async (req, res) => {
  const parsed = PutKey.safeParse(req.body);
  if (!parsed.success) return refuse(res, parsed.error);
  try {
    if (await putKey(me(req), parsed.data.blob, parsed.data.replace)) return res.json({ ok: true });
    res.status(409).json({ error: parsed.data.replace ? 'There is no key to replace' : 'Encryption is already set up for this account' });
  } catch (err) {
    console.error('[vault/key]', err);
    res.status(503).json({ error: 'Could not save right now' });
  }
});

router.post('/sync', async (req, res) => {
  const parsed = VaultSyncRequest.safeParse(req.body);
  if (!parsed.success) return refuse(res, parsed.error);
  try {
    res.set('Cache-Control', 'no-store');
    // No key: the account was deleted, or never set up. A device still holding rows must not
    // fill a fresh account with them.
    if (!(await getKey(me(req)))) return res.status(409).json({ error: 'This account has no encrypted notebook', erased: true });
    res.json(await vaultSync(me(req), parsed.data));
  } catch (err) {
    if (isBadData(err)) return res.status(422).json({ error: 'A change was rejected by the database' });
    console.error('[vault/sync]', err);
    res.status(503).json({ error: 'Could not sync right now' });
  }
});

router.get('/legacy', async (req, res) => {
  const since = z.coerce.number().int().min(0).safeParse(req.query.since ?? 0);
  if (!since.success) return refuse(res, since.error);
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await pull(me(req), since.data));
  } catch (err) {
    console.error('[vault/legacy]', err);
    res.status(503).json({ error: 'Could not read your earlier data right now' });
  }
});

router.post('/legacy/erase', async (req, res) => {
  try {
    const out = await erase(me(req));
    res.status(out.erased ? 200 : 409).json(out);
  } catch (err) {
    console.error('[vault/legacy/erase]', err);
    res.status(503).json({ error: 'Could not erase right now' });
  }
});

export default router;
