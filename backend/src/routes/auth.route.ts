import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { googleLogin, getMe, AuthError } from '../services/auth.service';
import { authLimiter } from '../middleware/rateLimit';
import { setAuthCookies, clearAuthCookies } from '../config/cookies';

const router = Router();

function fail(res: Response, err: unknown) {
  if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
  console.error('[auth]', err);
  return res.status(500).json({ error: 'Authentication failed' });
}

// POST /api/auth/google   { credential: <Google ID token> }
router.post('/google', authLimiter, async (req, res) => {
  const credential = req.body?.credential;
  if (typeof credential !== 'string' || !credential) {
    return res.status(400).json({ error: 'Missing Google credential' });
  }
  try {
    const result = await googleLogin(credential);
    setAuthCookies(res, result.token);
    res.json({ user: result.user });
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    res.json(await getMe((req as AuthRequest).userId));
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/auth/logout: clear this device's session cookies.
router.post('/logout', (_req, res) => {
  clearAuthCookies(res);
  res.json({ ok: true });
});

export default router;
