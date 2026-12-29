import { describe, expect, it } from 'vitest';
import { lineAmount, lineErrors, orderTotals, toCents } from '../src/components/orderEntry/orderLines';

const line = (UNITPRICE: string, QUANTITY: string, DISCOUNTPCT = '0') => ({ UNITPRICE, QUANTITY, DISCOUNTPCT });

describe('lineAmount', () => {
  it('multiplies price by quantity', () => {
    expect(lineAmount(line('14.00', '12'))).toBe(168);
  });

  it('applies the discount percentage', () => {
    expect(lineAmount(line('14.00', '12', '10'))).toBe(151.2);
    expect(lineAmount(line('20', '1', '100'))).toBe(0);
  });

  it('rounds to cents', () => {
    expect(lineAmount(line('19.45', '7', '15'))).toBe(115.73); // 115.7275
    expect(lineAmount(line('10.25', '3', '10'))).toBe(27.68); // 27.675
    expect(lineAmount(line('0.10', '3'))).toBe(0.3); // not 0.30000000000000004
  });

  it('rounds half a cent up even when floating point stores it just below', () => {
    expect(lineAmount(line('1.005', '1'))).toBe(1.01); // 1.005 is stored as 1.00499999…
    expect(lineAmount(line('1.015', '1'))).toBe(1.02);
    expect(lineAmount(line('1.255', '1'))).toBe(1.26);
    expect(lineAmount(line('2.01', '1', '50'))).toBe(1.01); // 1.005 after discount
  });

  it('handles fractional discounts', () => {
    expect(lineAmount(line('100', '1', '2.5'))).toBe(97.5);
  });

  it('treats a blank discount as no discount', () => {
    expect(lineAmount(line('9.80', '10', ''))).toBe(98);
  });

  it('counts a blank or invalid price or quantity as 0 while the user is typing', () => {
    expect(lineAmount(line('', '5'))).toBe(0);
    expect(lineAmount(line('12.50', ''))).toBe(0);
    expect(lineAmount(line('abc', '5'))).toBe(0);
  });

  it('matches the server for the same inputs', () => {
    // Server: ROUND(UNITPRICE * QUANTITY * (1 - DISCOUNT), 2) with DISCOUNT as a fraction (see orderEntryService)
    expect(lineAmount(line('14', '12', '10'))).toBe(151.2);
    expect(lineAmount(line('9.8', '10'))).toBe(98);
  });
});

describe('toCents', () => {
  it.each([
    [1.005, 1.01],
    [1.015, 1.02],
    [2.675, 2.68],
    [8.345, 8.35],
    [0.005, 0.01],
    [0.004999, 0],
    [1234567.885, 1234567.89],
    [0.1 + 0.2, 0.3],
    [151.2, 151.2],
    [0, 0],
  ])('rounds %d to %d', (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });
});

describe('orderTotals', () => {
  it('rounds a half-cent freight up in the total', () => {
    expect(orderTotals([line('10', '1')], '1.005').total).toBe(11.01);
  });

  it('sums the lines, adds freight and counts units', () => {
    const totals = orderTotals([line('14.00', '12', '10'), line('9.80', '10')], '10.00');
    expect(totals).toEqual({ subtotal: 249.2, freight: 10, total: 259.2, totalQty: 22 });
  });

  it('is all zeros for an empty order', () => {
    expect(orderTotals([], '0.00')).toEqual({ subtotal: 0, freight: 0, total: 0, totalQty: 0 });
  });

  it('treats blank or invalid freight as 0', () => {
    expect(orderTotals([line('5', '2')], '').freight).toBe(0);
    expect(orderTotals([line('5', '2')], 'abc').total).toBe(10);
  });

  it('rounds the subtotal and total to cents without floating-point drift', () => {
    const lines = Array.from({ length: 10 }, () => line('0.10', '1'));
    const totals = orderTotals(lines, '0.20');
    expect(totals.subtotal).toBe(1);
    expect(totals.total).toBe(1.2);
  });

  it('adds the already-rounded line amounts, as shown on screen', () => {
    // Each line is 0.335 → 0.34, so the subtotal is 0.68, not round(0.67)
    const totals = orderTotals([line('0.67', '1', '50'), line('0.67', '1', '50')], '0');
    expect(totals.subtotal).toBe(0.68);
  });

  it('ignores blank quantities in the unit count', () => {
    expect(orderTotals([line('5', '3'), line('5', '')], '0').totalQty).toBe(3);
  });
});

describe('lineErrors', () => {
  it('accepts a valid line', () => {
    expect(lineErrors(line('14.00', '12', '10'))).toEqual([]);
    expect(lineErrors(line('0', '32767', ''))).toEqual([]);
  });

  it.each(['0', '-1', '1.5', '32768', '', 'abc'])('rejects quantity "%s"', (qty) => {
    expect(lineErrors(line('1', qty))).toEqual(['Quantity must be a whole number from 1 to 32767']);
  });

  it.each(['', '  ', '-0.01', 'abc'])('rejects unit price "%s"', (price) => {
    expect(lineErrors(line(price, '1'))).toEqual(['Unit price must be 0 or more']);
  });

  it.each(['-1', '100.5', 'abc'])('rejects discount "%s"', (disc) => {
    expect(lineErrors(line('1', '1', disc))).toEqual(['Discount must be between 0 and 100%']);
  });

  it('reports every problem on the line', () => {
    expect(lineErrors(line('-1', '0', '200'))).toHaveLength(3);
  });
});
