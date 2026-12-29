import { afterEach, describe, expect, it } from 'vitest';
import { getLibrary } from '../src/config/database.js';

const original = process.env.IBMI_LIBRARY;
afterEach(() => {
  if (original === undefined) delete process.env.IBMI_LIBRARY;
  else process.env.IBMI_LIBRARY = original;
});

describe('getLibrary', () => {
  it('defaults to NORTHWIND', () => {
    delete process.env.IBMI_LIBRARY;
    expect(getLibrary()).toBe('NORTHWIND');
  });

  it('upper-cases the configured library', () => {
    process.env.IBMI_LIBRARY = 'nwtest';
    expect(getLibrary()).toBe('NWTEST');
  });

  it.each(['$LIB', '#LIB', '@LIB', 'A_B1'])('accepts the valid IBM i name %s', (name) => {
    process.env.IBMI_LIBRARY = name;
    expect(getLibrary()).toBe(name);
  });

  it.each(['1LIB', 'TOOLONGNAME1', 'NW; DROP TABLE X', 'NW.X', "NW'"])('rejects %s to prevent SQL injection', (name) => {
    process.env.IBMI_LIBRARY = name;
    expect(() => getLibrary()).toThrow(/Invalid IBMI_LIBRARY/);
  });
});
