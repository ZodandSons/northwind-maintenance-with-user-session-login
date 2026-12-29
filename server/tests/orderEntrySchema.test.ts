import { describe, expect, it } from 'vitest';
import { OrderEntrySchema, OrderLineSchema } from '../src/models/orderEntry.js';

const validOrder = () => ({
  CUSTOMERID: 'ALFKI',
  EMPLOYEEID: 1,
  ORDERDATE: '2026-12-29',
  SHIPVIA: 2,
  lines: [{ PRODUCTID: 11, UNITPRICE: 14, QUANTITY: 12 }],
});

const messages = (input: unknown) => {
  const r = OrderEntrySchema.safeParse(input);
  return r.success ? [] : r.error.errors.map((e) => e.message);
};

describe('OrderLineSchema', () => {
  it('defaults the discount to 0', () => {
    expect(OrderLineSchema.parse({ PRODUCTID: 1, UNITPRICE: 10, QUANTITY: 1 }).DISCOUNT).toBe(0);
  });

  it.each([
    [{ QUANTITY: 0 }, 'Quantity must be at least 1'],
    [{ QUANTITY: 1.5 }, 'Quantity must be a whole number'],
    [{ QUANTITY: 40000 }, 'Quantity must be 32767 or less'],
    [{ UNITPRICE: -1 }, 'Unit price cannot be negative'],
    [{ DISCOUNT: 1.1 }, 'Discount cannot exceed 100%'],
    [{ DISCOUNT: -0.1 }, 'Discount cannot be negative'],
  ])('rejects %j', (override, message) => {
    const r = OrderLineSchema.safeParse({ PRODUCTID: 1, UNITPRICE: 10, QUANTITY: 1, ...override });
    expect(r.success).toBe(false);
    expect(r.error!.errors[0].message).toBe(message);
  });
});

describe('OrderEntrySchema', () => {
  it('accepts a minimal valid order and fills defaults', () => {
    const o = OrderEntrySchema.parse(validOrder());
    expect(o.FREIGHT).toBe(0);
    expect(o.REQUIREDDATE).toBeNull();
    expect(o.SHIPNAME).toBeNull();
    expect(o.lines[0].DISCOUNT).toBe(0);
  });

  it('trims ship-to fields and turns blanks into null', () => {
    const o = OrderEntrySchema.parse({ ...validOrder(), SHIPNAME: '  Alfreds  ', SHIPCITY: '   ', REQUIREDDATE: '' });
    expect(o.SHIPNAME).toBe('Alfreds');
    expect(o.SHIPCITY).toBeNull();
    expect(o.REQUIREDDATE).toBeNull();
  });

  it('requires a customer', () => {
    expect(messages({ ...validOrder(), CUSTOMERID: '  ' })).toContain('Customer is required');
  });

  it('requires a salesperson and shipper', () => {
    expect(messages({ ...validOrder(), EMPLOYEEID: null })).toContain('Salesperson is required');
    expect(messages({ ...validOrder(), SHIPVIA: undefined })).toContain('Ship via is required');
  });

  it('requires at least one line', () => {
    expect(messages({ ...validOrder(), lines: [] })).toContain('An order needs at least one line');
  });

  it('rejects more than 200 lines', () => {
    const lines = Array.from({ length: 201 }, (_, i) => ({ PRODUCTID: i + 1, UNITPRICE: 1, QUANTITY: 1 }));
    expect(messages({ ...validOrder(), lines })).toContain('An order can have at most 200 lines');
  });

  it('rejects a required date before the order date', () => {
    expect(messages({ ...validOrder(), REQUIREDDATE: '2026-12-01' })).toContain('Required date cannot be before the order date');
  });

  it('accepts a required date on or after the order date', () => {
    expect(OrderEntrySchema.safeParse({ ...validOrder(), REQUIREDDATE: '2026-12-29' }).success).toBe(true);
  });

  it('rejects the same product on two lines', () => {
    const lines = [
      { PRODUCTID: 11, UNITPRICE: 14, QUANTITY: 1 },
      { PRODUCTID: 11, UNITPRICE: 14, QUANTITY: 2 },
    ];
    expect(messages({ ...validOrder(), lines })[0]).toMatch(/Each product can appear only once/);
  });

  it('rejects ship-to text that is too long', () => {
    expect(messages({ ...validOrder(), SHIPCITY: 'X'.repeat(16) })).toContain('Ship city must be 15 characters or less');
  });

  it('rejects badly formatted dates', () => {
    expect(messages({ ...validOrder(), ORDERDATE: '12/29/2026' })).toContain('Order date must be a date (YYYY-MM-DD)');
  });
});
