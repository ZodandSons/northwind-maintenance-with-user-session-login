import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { PoolType } from '../config/database.js';
import { OrderEntrySchema } from '../models/orderEntry.js';
import { orderEntryService } from '../services/orderEntryService.js';

const pool = (res: Response) => res.locals.pool as PoolType;
const intParam = (v: unknown, fallback: number) => parseInt(String(v ?? '')) || fallback;

function orderIdParam(req: Request, res: Response): number | null {
  const id = Number(req.params.orderId);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Order ID must be a positive whole number' });
    return null;
  }
  return id;
}

export class OrderEntryController {
  async customerSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await orderEntryService.customerSummary(pool(res), req.params.customerId));
    } catch (error) {
      next(error);
    }
  }

  async customerOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(
        await orderEntryService.customerOrders(
          pool(res),
          req.params.customerId,
          intParam(req.query.page, 1),
          intParam(req.query.limit, 10)
        )
      );
    } catch (error) {
      next(error);
    }
  }

  async customerFavourites(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await orderEntryService.customerFavourites(pool(res), req.params.customerId));
    } catch (error) {
      next(error);
    }
  }

  async getOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = orderIdParam(req, res);
      if (id === null) return;
      res.json(await orderEntryService.getOrder(pool(res), id));
    } catch (error) {
      next(error);
    }
  }

  async createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const order = OrderEntrySchema.parse(req.body ?? {});
      const created = await orderEntryService.createOrder(pool(res), order);
      res.status(201).json(created);
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ error: error.errors.map((e) => e.message).join('; '), details: error.errors });
        return;
      }
      next(error);
    }
  }

  async searchProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(
        await orderEntryService.searchProducts(pool(res), {
          q: (req.query.q as string) || '',
          categoryId: intParam(req.query.categoryId, 0) || undefined,
          includeDiscontinued: req.query.includeDiscontinued === 'true',
          inStockOnly: req.query.inStockOnly === 'true',
          page: intParam(req.query.page, 1),
          limit: intParam(req.query.limit, 10),
        })
      );
    } catch (error) {
      next(error);
    }
  }

  async productHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = Number(req.params.productId);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Product ID must be a positive whole number' });
        return;
      }
      res.json(await orderEntryService.productHistory(pool(res), id));
    } catch (error) {
      next(error);
    }
  }
}

export const orderEntryController = new OrderEntryController();
