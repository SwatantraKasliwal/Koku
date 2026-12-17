import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { searchFoods } from '../services/nutrition.service';

const router = Router();

// GET /api/foods/search?q=chicken[&fast=1]
//   { results, corrected }: corrected is the spelling searched when the typed one was fixed.
//   fast=1: the shared food table only; omit it to ask USDA / Open Food Facts too.
router.get('/search', authenticate, async (req, res) => {
  const raw = typeof req.query.q === 'string' ? req.query.q : '';
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return res.status(400).json({ error: 'q must be at least 2 characters' });

  try {
    const { results, corrected } = await searchFoods(q, { fast: req.query.fast === '1' });
    res.set('Cache-Control', 'no-store');
    res.json({ results, corrected: corrected ?? null });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Food search failed' });
  }
});

export default router;
