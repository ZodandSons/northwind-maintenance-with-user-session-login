import { vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import type { PoolType } from '../src/config/database.js';

/** A fake Mapepire pool. `execute` resolves with `{ data }` from the queued results, in order. */
export function fakePool(...results: Array<unknown[] | Error>) {
  const queue = [...results];
  const execute = vi.fn(async (_sql: string, _opts?: { parameters?: unknown[] }) => {
    const next = queue.shift() ?? [];
    if (next instanceof Error) throw next;
    return { data: next };
  });
  const end = vi.fn();
  return { pool: { execute, end } as unknown as PoolType, execute, end };
}

/** Minimal Express response double that records status and JSON body. */
export function fakeRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    locals: {} as Record<string, unknown>,
    status: vi.fn(function (this: typeof res, code: number) {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((b: unknown) => {
      res.body = b;
      return res;
    }),
  };
  return res as typeof res & Response;
}

export function fakeReq(init: Partial<Request> = {}): Request {
  return { body: {}, query: {}, ...init } as Request;
}

export const fakeNext = () => vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;

/** Collapse whitespace so SQL assertions are not sensitive to indentation. */
export const sql = (s: string) => s.replace(/\s+/g, ' ').trim();
