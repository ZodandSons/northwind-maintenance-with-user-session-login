import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDate, formatField, formatMoney, formatPercent, todayIso } from '../src/utils/format';
import type { ColumnMeta } from '../src/types/meta';

const usd = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(n);
const col = (c: Partial<ColumnMeta>): ColumnMeta => ({ name: 'X', label: 'X', type: 'varchar', listed: true, searchable: true, ...c });

afterEach(() => {
  vi.useRealTimers();
});

describe('formatMoney', () => {
  it('formats numbers as USD', () => {
    expect(formatMoney(1234.5)).toBe(usd(1234.5));
    expect(formatMoney(0)).toBe(usd(0));
  });
  it('shows a dash for missing values', () => {
    expect(formatMoney(null)).toBe('-');
    expect(formatMoney(undefined)).toBe('-');
  });
});

describe('formatPercent', () => {
  it('converts fractions to percentages', () => {
    expect(formatPercent(0.15)).toBe('15%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(1)).toBe('100%');
  });
  it('tidies Db2 REAL rounding noise to two decimals', () => {
    expect(formatPercent(0.15000000596)).toBe('15%');
    expect(formatPercent(0.12345)).toBe('12.35%');
  });
  it('shows a dash for missing values', () => {
    expect(formatPercent(null)).toBe('-');
  });
});

describe('formatDate', () => {
  it('formats ISO dates in the local format without a timezone shift', () => {
    expect(formatDate('2026-01-01')).toBe(new Date(2026, 0, 1).toLocaleDateString());
  });
  it('returns unparseable values unchanged', () => {
    expect(formatDate('not a date')).toBe('not a date');
  });
  it('shows a dash for empty values', () => {
    expect(formatDate('')).toBe('-');
    expect(formatDate(null)).toBe('-');
  });
});

describe('todayIso', () => {
  it('returns the local date as yyyy-mm-dd, with an optional day offset', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 30));
    expect(todayIso()).toBe('2026-12-31');
    expect(todayIso(1)).toBe('2027-01-01');
    expect(todayIso(-31)).toBe('2026-11-30');
  });
});

describe('formatField', () => {
  it('shows No for empty booleans and a dash for other empty values', () => {
    expect(formatField(col({ type: 'boolean' }), null)).toBe('No');
    expect(formatField(col({ type: 'varchar' }), '')).toBe('-');
  });

  it('uses the lookup label for foreign keys', () => {
    const lookups = { shippers: [{ value: 3, label: 'Federal Shipping' }] };
    expect(formatField(col({ type: 'integer', references: 'shippers' }), 3, lookups)).toBe('Federal Shipping');
    expect(formatField(col({ type: 'integer', references: 'shippers' }), '3', lookups)).toBe('Federal Shipping');
  });

  it('falls back to the raw value when the lookup has no match', () => {
    expect(formatField(col({ type: 'integer', references: 'shippers' }), 9, { shippers: [] })).toBe('9');
  });

  it('formats by column type', () => {
    expect(formatField(col({ type: 'money' }), '14.5')).toBe(usd(14.5));
    expect(formatField(col({ type: 'percent' }), 0.25)).toBe('25%');
    expect(formatField(col({ type: 'date' }), '2026-01-01')).toBe(new Date(2026, 0, 1).toLocaleDateString());
    expect(formatField(col({ type: 'boolean' }), true)).toBe('Yes');
    expect(formatField(col({ type: 'boolean' }), 1)).toBe('Yes');
    expect(formatField(col({ type: 'boolean' }), false)).toBe('No');
    expect(formatField(col({ type: 'real' }), 1234.5)).toBe(new Intl.NumberFormat().format(1234.5));
    expect(formatField(col({ type: 'integer' }), 10248)).toBe('10248');
  });
});
