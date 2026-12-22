import { Router } from 'express';
import auth from './auth.route';
import foods from './foods.route';
import sync from './sync.route';
import vault from './vault.route';
import { jobs, push } from './push.route';
import email from './email.route';

const router = Router();

router.use('/auth', auth);
router.use('/foods', foods);
router.use('/sync', sync);
router.use('/vault', vault);
router.use('/push', push);
router.use('/jobs', jobs);
router.use('/email', email);

export default router;
