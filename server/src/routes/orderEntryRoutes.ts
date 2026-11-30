import { Router } from 'express';
import { orderEntryController as c } from '../controllers/orderEntryController.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.use(requireAuth);

router.get('/customers/:customerId/summary', (req, res, next) => c.customerSummary(req, res, next));
router.get('/customers/:customerId/orders', (req, res, next) => c.customerOrders(req, res, next));
router.get('/customers/:customerId/favourites', (req, res, next) => c.customerFavourites(req, res, next));
router.get('/orders/:orderId', (req, res, next) => c.getOrder(req, res, next));
router.post('/orders', (req, res, next) => c.createOrder(req, res, next));
router.get('/products', (req, res, next) => c.searchProducts(req, res, next));
router.get('/products/:productId/history', (req, res, next) => c.productHistory(req, res, next));

export default router;
