import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, translateDbError } from '../src/middleware/dbErrors.js';
import type { AppError } from '../src/middleware/errorHandler.js';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('translateDbError', () => {
  it.each([
    ['[SQL0803] Duplicate key value specified.', 409, 'already exists'],
    ['SQLSTATE=23505', 409, 'already exists'],
    ['[SQL0532] Delete prevented by referential constraint', 409, 'other records refer to it'],
    ['[SQL0530] Operation not allowed by referential constraint', 400, 'referenced record does not exist'],
    ['[SQL0531] Update of parent key prevented', 409, 'key cannot be changed'],
    ['[SQL0545] INSERT not allowed by check constraint', 400, 'breaks a database rule'],
    ['[SQL0407] Null values not allowed in column', 400, 'required value is missing'],
    ['[SQL0404] Value for column too long', 400, 'too long'],
    ['[SQL0181] Value in date string not valid', 400, 'date value is not valid'],
    ['[SQL0551] Not authorized to object ORDERS', 403, 'not authorised'],
    ['[SQL0913] Row or object ORDERS in NORTHWIND type *FILE in use', 409, 'locked by another job'],
    ['[SQL0204] ORDERS in NORTHWIND type *FILE not found', 500, 'table was not found'],
  ])('maps "%s" to HTTP %i', (message, status, text) => {
    const result = translateDbError(new Error(message)) as AppError;
    expect(result.statusCode).toBe(status);
    expect(result.isOperational).toBe(true);
    expect(result.message).toContain(text);
  });

  it('matches on the sqlstate property as well as the message', () => {
    const err = Object.assign(new Error('Statement failed'), { sqlstate: 'SQLSTATE=23504' });
    expect((translateDbError(err) as AppError).statusCode).toBe(409);
  });

  it('keeps the original stack trace', () => {
    const err = new Error('SQL0803 duplicate');
    expect((translateDbError(err) as AppError).stack).toBe(err.stack);
  });

  it('returns unrecognised errors unchanged', () => {
    const err = new Error('Connection reset');
    expect(translateDbError(err)).toBe(err);
  });

  it('returns non-Error values unchanged', () => {
    expect(translateDbError('boom')).toBe('boom');
    expect(translateDbError(undefined)).toBeUndefined();
  });
});

describe('httpError', () => {
  it('builds an operational error with a status code', () => {
    const err = httpError(404, 'Customer not found');
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('Customer not found');
    expect(err.statusCode).toBe(404);
    expect(err.isOperational).toBe(true);
  });
});
