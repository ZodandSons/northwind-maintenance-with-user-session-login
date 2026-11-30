import { Router } from 'express';
import { tableController } from '../controllers/tableController.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.use(requireAuth);

router.get('/tables', (req, res) => tableController.meta(req, res));
router.get('/counts', (req, res, next) => tableController.counts(req, res, next));

export default router;
