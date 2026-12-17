import { Router } from 'express';
import auth from './auth.route';
import foods from './foods.route';
import sync from './sync.route';
import thaliProfile from './thaliProfile.route';

const router = Router();

router.use('/auth', auth);
router.use('/foods', foods);
router.use('/sync', sync);
router.use('/thali-profile', thaliProfile);

export default router;
