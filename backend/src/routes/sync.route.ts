import { Router } from 'express';

const router = Router();

// POST /api/sync was the plain-text sync of versions before 2.0. Everything is end-to-end
// encrypted now (POST /api/vault/sync), and plain rows are no longer accepted from anyone:
// an older app is told to update, and keeps its unsent changes on the device until it has.
router.post('/', (_req, res) => {
  res.status(410).json({ error: 'This version of the app is out of date. Update to keep syncing.' });
});

export default router;
