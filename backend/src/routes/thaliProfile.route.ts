import { Router } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { prisma } from '../db/client';

const router = Router();

// GET /api/thali-profile: what the user already told Thali, to pre-fill the calorie
// onboarding. Read only: Notepad never writes Thali's profile. null when there is none.
router.get('/', authenticate, async (req, res) => {
  try {
    const p = await prisma.profile.findUnique({ where: { id: (req as AuthRequest).userId } });
    res.json(p && {
      sex:           p.sex,
      age:           p.age,
      heightCm:      Number(p.heightCm),
      weightKg:      Number(p.weightKg),
      activityLevel: Number(p.activityLevel),
      goal:          p.goal,
    });
  } catch (err) {
    console.error('[thali-profile]', err);
    res.status(500).json({ error: 'Could not read your Thali profile' });
  }
});

export default router;
