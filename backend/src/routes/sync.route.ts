import { Router } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { SyncRequest } from '../sync/tables';
import { sync, isBadData } from '../sync/sync.service';

const router = Router();

// POST /api/sync   { since, changes: { notes: [...], food_entries: [...] } }
//   Saves the client's changed rows, returns every row changed since `since`.
//   422 = one of the rows is unacceptable; anything 5xx is worth retrying.
router.post('/', authenticate, async (req, res) => {
  const parsed = SyncRequest.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(422).json({ error: `${issue.path.join('.')}: ${issue.message}` });
  }
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await sync((req as AuthRequest).userId, parsed.data));
  } catch (err) {
    if (isBadData(err)) return res.status(422).json({ error: 'A change was rejected by the database' });
    console.error('[sync]', err);
    res.status(503).json({ error: 'Could not sync right now' });
  }
});

export default router;
