import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler, notFoundHandler, type AppError } from '../src/middleware/errorHandler.js';
import { fakeNext, fakeReq, fakeRes } from './helpers.js';

const originalEnv = process.env.NODE_ENV;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  process.env.NODE_ENV = originalEnv;
});

describe('errorHandler', () => {
  it('returns the message and status of an operational error', () => {
    const err: AppError = Object.assign(new Error('Customer not found'), { statusCode: 404, isOperational: true });
    const res = fakeRes();
    errorHandler(err, fakeReq(), res, fakeNext());
    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({ error: 'Customer not found' });
  });

  it('hides the message of an unexpected error and returns 500', () => {
    process.env.NODE_ENV = 'production';
    const res = fakeRes();
    errorHandler(new Error('password=secret leaked'), fakeReq(), res, fakeNext());
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('includes the stack trace only in development', () => {
    process.env.NODE_ENV = 'development';
    const res = fakeRes();
    errorHandler(new Error('x'), fakeReq(), res, fakeNext());
    expect(res.body).toHaveProperty('stack');
  });
});

describe('notFoundHandler', () => {
  it('returns 404', () => {
    const res = fakeRes();
    notFoundHandler(fakeReq(), res);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
