import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { requireAuth } from '../src/middleware/requireAuth.js';
import { sessionPoolManager } from '../src/services/sessionPoolManager.js';
import { fakeNext, fakePool, fakeRes } from './helpers.js';

const req = (userId?: string) =>
  ({ sessionID: 'sid-1', session: { userId, destroy: vi.fn((cb: () => void) => cb()) } }) as unknown as Request;

afterEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  sessionPoolManager.destroyAll();
});

describe('requireAuth', () => {
  it('rejects a request without a logged-in user', () => {
    const res = fakeRes();
    const next = fakeNext();
    requireAuth(req(), res, next);
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Not authenticated' });
    expect(next).not.toHaveBeenCalled();
  });

  it('destroys the session when its connection pool is gone', () => {
    const r = req('ALICE');
    const res = fakeRes();
    requireAuth(r, res, fakeNext());
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Session expired, please log in again' });
    expect(r.session.destroy).toHaveBeenCalled();
  });

  it('attaches the pool, touches the session and calls next', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { pool } = fakePool();
    sessionPoolManager.create('sid-1', 'ALICE', pool);
    const touch = vi.spyOn(sessionPoolManager, 'touch');
    const res = fakeRes();
    const next = fakeNext();
    requireAuth(req('ALICE'), res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.locals.pool).toBe(pool);
    expect(touch).toHaveBeenCalledWith('sid-1');
  });
});
