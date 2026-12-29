import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionPoolManager } from '../src/services/sessionPoolManager.js';
import { fakePool } from './helpers.js';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  sessionPoolManager.destroyAll();
  vi.useRealTimers();
});

describe('sessionPoolManager', () => {
  it('stores and returns a pool per session', () => {
    const a = fakePool();
    const b = fakePool();
    sessionPoolManager.create('s1', 'ALICE', a.pool);
    sessionPoolManager.create('s2', 'BOB', b.pool);
    expect(sessionPoolManager.get('s1')).toBe(a.pool);
    expect(sessionPoolManager.get('s2')).toBe(b.pool);
    expect(sessionPoolManager.get('unknown')).toBeNull();
  });

  it('destroy ends the pool and forgets the session', () => {
    const a = fakePool();
    sessionPoolManager.create('s1', 'ALICE', a.pool);
    sessionPoolManager.destroy('s1');
    expect(a.end).toHaveBeenCalledOnce();
    expect(sessionPoolManager.get('s1')).toBeNull();
  });

  it('destroy of an unknown session does nothing', () => {
    expect(() => sessionPoolManager.destroy('nope')).not.toThrow();
  });

  it('destroyAll ends every pool', () => {
    const a = fakePool();
    const b = fakePool();
    sessionPoolManager.create('s1', 'ALICE', a.pool);
    sessionPoolManager.create('s2', 'BOB', b.pool);
    sessionPoolManager.destroyAll();
    expect(a.end).toHaveBeenCalledOnce();
    expect(b.end).toHaveBeenCalledOnce();
    expect(sessionPoolManager.get('s1')).toBeNull();
  });

  it('cleanup removes pools idle longer than the timeout', () => {
    const idle = fakePool();
    const active = fakePool();
    sessionPoolManager.startCleanup(10 * 60 * 1000); // 10-minute timeout, checked every 5 minutes
    sessionPoolManager.create('idle', 'IDLE', idle.pool);
    sessionPoolManager.create('active', 'ACTIVE', active.pool);

    vi.advanceTimersByTime(9 * 60 * 1000);
    sessionPoolManager.touch('active');
    vi.advanceTimersByTime(6 * 60 * 1000); // cleanup runs at 15 minutes

    expect(idle.end).toHaveBeenCalledOnce();
    expect(sessionPoolManager.get('idle')).toBeNull();
    expect(active.end).not.toHaveBeenCalled();
    expect(sessionPoolManager.get('active')).toBe(active.pool);
  });

  it('touch of an unknown session does nothing', () => {
    expect(() => sessionPoolManager.touch('nope')).not.toThrow();
  });
});
