import { describe, expect, it } from 'vitest';
import { buildRecordSchema, columnSchema, getRecordSchema } from '../src/models/schemaBuilder.js';
import { getTableDef, type ColumnDef } from '../src/models/tableDefinitions.js';

const def = (key: string) => getTableDef(key)!;
const col = (c: Partial<ColumnDef>): ColumnDef => ({ name: 'X', label: 'Field', type: 'varchar', ...c });
const firstError = (r: { success: boolean; error?: { errors: { message: string }[] } }) => r.error?.errors[0]?.message;

describe('buildRecordSchema', () => {
  it('omits identity columns', () => {
    const shape = buildRecordSchema(def('products'), 'create').shape;
    expect(shape).not.toHaveProperty('PRODUCTID');
    expect(shape).toHaveProperty('PRODUCTNAME');
  });

  it('omits primary keys in update mode but not in create mode', () => {
    expect(buildRecordSchema(def('customers'), 'create').shape).toHaveProperty('CUSTOMERID');
    expect(buildRecordSchema(def('customers'), 'update').shape).not.toHaveProperty('CUSTOMERID');
  });

  it('accepts a valid customer and trims text', () => {
    const r = buildRecordSchema(def('customers'), 'create').parse({ CUSTOMERID: ' ALFKI ', COMPANYNAME: 'Alfreds', CITY: '' });
    expect(r.CUSTOMERID).toBe('ALFKI');
    expect(r.CITY).toBeNull();
    expect(r.PHONE).toBeNull();
  });

  it('reports a missing required value', () => {
    const r = buildRecordSchema(def('customers'), 'create').safeParse({ CUSTOMERID: 'ALFKI', COMPANYNAME: '   ' });
    expect(r.success).toBe(false);
    expect(firstError(r)).toBe('Company Name is required');
  });

  it('enforces maximum length', () => {
    const r = buildRecordSchema(def('customers'), 'create').safeParse({ CUSTOMERID: 'TOOLONG', COMPANYNAME: 'X' });
    expect(firstError(r)).toBe('Customer ID must be 5 characters or less');
  });

  it('applies column defaults for blank numeric values', () => {
    const r = buildRecordSchema(def('orderdetails'), 'create').parse({ ORDERID: '10248', PRODUCTID: 11, UNITPRICE: '', QUANTITY: '', DISCOUNT: '' });
    expect(r).toEqual({ ORDERID: 10248, PRODUCTID: 11, UNITPRICE: 0, QUANTITY: 1, DISCOUNT: 0 });
  });

  it('does not require an autoUuid key on create', () => {
    const r = buildRecordSchema(def('agentguidance'), 'create').parse({ GUIDANCE: 'Be nice' });
    expect(r.ID).toBeNull();
    expect(r.GLOBAL).toBe(0);
  });
});

describe('columnSchema — numbers', () => {
  it('coerces numeric strings', () => {
    expect(columnSchema(col({ type: 'integer' }), 'create').parse('42')).toBe(42);
  });

  it('rejects non-numeric text', () => {
    const r = columnSchema(col({ type: 'integer' }), 'create').safeParse('abc');
    expect(firstError(r)).toBe('Field must be a number');
  });

  it('requires whole numbers for integer and smallint', () => {
    expect(firstError(columnSchema(col({ type: 'integer' }), 'create').safeParse(1.5))).toBe('Field must be a whole number');
    expect(firstError(columnSchema(col({ type: 'smallint' }), 'create').safeParse('2.5'))).toBe('Field must be a whole number');
  });

  it('enforces the smallint range', () => {
    expect(columnSchema(col({ type: 'smallint' }), 'create').safeParse(32767).success).toBe(true);
    expect(firstError(columnSchema(col({ type: 'smallint' }), 'create').safeParse(32768))).toBe('Field must be 32767 or less');
  });

  it('enforces min and max bounds', () => {
    const s = columnSchema(col({ type: 'money', min: 0 }), 'create');
    expect(firstError(s.safeParse(-1))).toBe('Field must be at least 0');
  });

  it('shows percent bounds as percentages', () => {
    const s = columnSchema(col({ type: 'percent', min: 0, max: 1 }), 'create');
    expect(s.parse('0.25')).toBe(0.25);
    expect(firstError(s.safeParse(1.5))).toBe('Field must be at most 100%');
  });

  it('allows null for optional numbers', () => {
    expect(columnSchema(col({ type: 'integer' }), 'create').parse('')).toBeNull();
  });
});

describe('columnSchema — text, dates and booleans', () => {
  it('converts numbers to strings for text columns', () => {
    expect(columnSchema(col({ type: 'varchar' }), 'create').parse(123)).toBe('123');
  });

  it('does not trim CLOB values', () => {
    expect(columnSchema(col({ type: 'clob' }), 'create').parse('  notes  ')).toBe('  notes  ');
  });

  it('accepts ISO dates and rejects other formats', () => {
    const s = columnSchema(col({ type: 'date' }), 'create');
    expect(s.parse('2026-12-29')).toBe('2026-12-29');
    expect(s.parse('')).toBeNull();
    expect(firstError(s.safeParse('29/12/2026'))).toBe('Field must be a date (YYYY-MM-DD)');
  });

  it.each([
    [true, 1], [1, 1], ['1', 1], ['true', 1],
    [false, 0], [0, 0], ['0', 0], ['false', 0], ['', 0], [null, 0],
  ])('maps boolean input %j to %i', (input, expected) => {
    expect(columnSchema(col({ type: 'boolean' }), 'create').parse(input)).toBe(expected);
  });

  it('rejects unrecognised boolean input', () => {
    expect(firstError(columnSchema(col({ type: 'boolean' }), 'create').safeParse('yes'))).toBe('Field must be yes or no');
  });
});

describe('getRecordSchema', () => {
  it('caches schemas per table and mode', () => {
    expect(getRecordSchema(def('region'), 'create')).toBe(getRecordSchema(def('region'), 'create'));
    expect(getRecordSchema(def('region'), 'create')).not.toBe(getRecordSchema(def('region'), 'update'));
  });
});
