import { Router } from 'express';
import { tableController } from '../controllers/tableController.js';
import { requireAuth } from '../middleware/requireAuth.js';

/**
 * Generic maintenance endpoints for every table in the registry.
 *
 * Records are addressed by their primary key in the query string, which
 * handles composite keys uniformly, e.g.
 *   GET /api/v1/tables/orderdetails/record?ORDERID=10248&PRODUCTID=11
 */
const router = Router();

router.use(requireAuth);

router.get('/:table', (req, res, next) => tableController.list(req, res, next));
router.post('/:table', (req, res, next) => tableController.create(req, res, next));
router.get('/:table/lookup', (req, res, next) => tableController.lookup(req, res, next));
router.get('/:table/next-key', (req, res, next) => tableController.nextKey(req, res, next));
router.get('/:table/record', (req, res, next) => tableController.getOne(req, res, next));
router.put('/:table/record', (req, res, next) => tableController.update(req, res, next));
router.delete('/:table/record', (req, res, next) => tableController.delete(req, res, next));

export default router;
