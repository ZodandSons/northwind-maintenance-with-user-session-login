import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { PoolType } from '../config/database.js';
import { TableDef, TABLES, getTableDef, isListed, isSearchable } from '../models/tableDefinitions.js';
import { getRecordSchema } from '../models/schemaBuilder.js';
import { tableService } from '../services/tableService.js';

function resolveTable(req: Request, res: Response): TableDef | null {
  const def = getTableDef(req.params.table);
  if (!def) {
    res.status(404).json({ error: `Unknown table: ${req.params.table}` });
    return null;
  }
  return def;
}

function validationFailed(res: Response, error: ZodError): void {
  res.status(400).json({
    error: error.errors.map((e) => e.message).join('; '),
    details: error.errors,
  });
}

export class TableController {
  /** GET /api/v1/meta/tables — the registry, for the client to render screens. */
  meta(_req: Request, res: Response): void {
    res.json(
      TABLES.map((t) => ({
        key: t.key,
        table: t.table,
        label: t.label,
        singular: t.singular,
        description: t.description,
        group: t.group,
        icon: t.icon,
        hasLookup: !!t.lookup,
        columns: t.columns.map((c) => ({ ...c, listed: isListed(c), searchable: isSearchable(c) })),
      }))
    );
  }

  /** GET /api/v1/meta/counts */
  async counts(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(await tableService.counts(res.locals.pool as PoolType));
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      const filters =
        req.query.filter && typeof req.query.filter === 'object'
          ? Object.fromEntries(Object.entries(req.query.filter as Record<string, unknown>).map(([k, v]) => [k, String(v)]))
          : undefined;
      const result = await tableService.list(res.locals.pool as PoolType, def, {
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(req.query.limit as string) || 20,
        search: (req.query.q as string) || '',
        filters,
        sort: (req.query.sort as string) || undefined,
        dir: req.query.dir === 'desc' ? 'desc' : 'asc',
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  async lookup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      res.json(await tableService.lookup(res.locals.pool as PoolType, def));
    } catch (error) {
      next(error);
    }
  }

  async nextKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      res.json({ next: await tableService.nextKey(res.locals.pool as PoolType, def) });
    } catch (error) {
      next(error);
    }
  }

  async getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      const key = tableService.parseKey(def, req.query as Record<string, unknown>);
      const record = await tableService.findByKey(res.locals.pool as PoolType, def, key);
      if (!record) {
        res.status(404).json({ error: `${def.singular} not found` });
        return;
      }
      res.json(record);
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      const data = getRecordSchema(def, 'create').parse(req.body ?? {});
      const record = await tableService.create(res.locals.pool as PoolType, def, data);
      res.status(201).json(record);
    } catch (error) {
      if (error instanceof ZodError) return validationFailed(res, error);
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      const key = tableService.parseKey(def, req.query as Record<string, unknown>);
      const data = getRecordSchema(def, 'update').parse(req.body ?? {});
      const record = await tableService.update(res.locals.pool as PoolType, def, key, data);
      if (!record) {
        res.status(404).json({ error: `${def.singular} not found` });
        return;
      }
      res.json(record);
    } catch (error) {
      if (error instanceof ZodError) return validationFailed(res, error);
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const def = resolveTable(req, res);
      if (!def) return;
      const key = tableService.parseKey(def, req.query as Record<string, unknown>);
      const deleted = await tableService.delete(res.locals.pool as PoolType, def, key);
      if (!deleted) {
        res.status(404).json({ error: `${def.singular} not found` });
        return;
      }
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}

export const tableController = new TableController();
