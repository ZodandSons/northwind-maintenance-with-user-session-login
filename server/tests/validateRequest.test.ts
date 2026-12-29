import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { validateBody, validateQuery } from '../src/middleware/validateRequest.js';
import { fakeNext, fakeReq, fakeRes } from './helpers.js';

const schema = z.object({ page: z.coerce.number().int().min(1) });

describe('validateBody', () => {
  it('replaces the body with the parsed value and calls next', () => {
    const req = fakeReq({ body: { page: '3' } });
    const next = fakeNext();
    validateBody(schema)(req, fakeRes(), next);
    expect(req.body).toEqual({ page: 3 });
    expect(next).toHaveBeenCalledWith();
  });

  it('responds 400 with details when validation fails', () => {
    const res = fakeRes();
    const next = fakeNext();
    validateBody(schema)(fakeReq({ body: { page: 0 } }), res, next);
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ error: 'Validation failed', details: [expect.objectContaining({ path: ['page'] })] });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes non-Zod errors to next', () => {
    const boom = new Error('boom');
    const throwing = z.any().transform(() => {
      throw boom;
    });
    const next = fakeNext();
    validateBody(throwing)(fakeReq(), fakeRes(), next);
    expect(next).toHaveBeenCalledWith(boom);
  });
});

describe('validateQuery', () => {
  it('replaces the query with the parsed value', () => {
    const req = fakeReq({ query: { page: '2' } as never });
    const next = fakeNext();
    validateQuery(schema)(req, fakeRes(), next);
    expect(req.query).toEqual({ page: 2 });
    expect(next).toHaveBeenCalledOnce();
  });

  it('responds 400 when the query is invalid', () => {
    const res = fakeRes();
    validateQuery(schema)(fakeReq({ query: { page: 'abc' } as never }), res, fakeNext());
    expect(res.statusCode).toBe(400);
  });
});
