import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DISCOUNT_EXACT, LINE_AMOUNT, orderEntryService } from '../src/services/orderEntryService.js';
import { OrderEntrySchema } from '../src/models/orderEntry.js';
import type { PoolType } from '../src/config/database.js';
import { fakePool, sql } from './helpers.js';

beforeEach(() => {
  delete process.env.IBMI_LIBRARY;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const order = (overrides: Record<string, unknown> = {}) =>
  OrderEntrySchema.parse({
    CUSTOMERID: 'ALFKI',
    EMPLOYEEID: 1,
    ORDERDATE: '2026-12-29',
    SHIPVIA: 2,
    FREIGHT: 10,
    SHIPNAME: 'Alfreds',
    lines: [
      { PRODUCTID: 11, UNITPRICE: 14, QUANTITY: 12, DISCOUNT: 0.1 },
      { PRODUCTID: 42, UNITPRICE: 9.8, QUANTITY: 10 },
    ],
    ...overrides,
  });

const refsOk = [{ C: 1, E: 1, S: 1 }];
const productsOk = [
  { PRODUCTID: 11, PRODUCTNAME: 'Queso Cabrales', DISCONTINUED: 0 },
  { PRODUCTID: 42, PRODUCTNAME: 'Singaporean Hokkien', DISCONTINUED: 0 },
];
const header = [{ ORDERID: 11078, CUSTOMERID: 'ALFKI', FREIGHT: '10.0000', ORDERDATE: '2026-12-29' }];
const lines = [
  { PRODUCTID: 11, PRODUCTNAME: 'Queso Cabrales', UNITPRICE: 14, QUANTITY: 12, DISCOUNT: 0.10000000149, EXTENDEDPRICE: '151.20' },
  { PRODUCTID: 42, PRODUCTNAME: 'Singaporean Hokkien', UNITPRICE: 9.8, QUANTITY: 10, DISCOUNT: 0, EXTENDEDPRICE: '98.00' },
];

describe('createOrder', () => {
  it('inserts the header, then all lines in one statement, and returns the order', async () => {
    const { pool, execute } = fakePool(refsOk, productsOk, [{ ORDERID: 11078 }], [], header, lines);
    const result = await orderEntryService.createOrder(pool, order());

    expect(sql(execute.mock.calls[2][0])).toMatch(/^SELECT ORDERID FROM FINAL TABLE \( INSERT INTO NORTHWIND.ORDERS/);
    expect(execute.mock.calls[2][1]?.parameters).toEqual(['ALFKI', 1, '2026-12-29', null, 2, 10, 'Alfreds', null, null, null, null, null]);

    expect(sql(execute.mock.calls[3][0])).toContain('VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)');
    expect(execute.mock.calls[3][1]?.parameters).toEqual([11078, 11, 14, 12, 0.1, 11078, 42, 9.8, 10, 0]);

    expect(result.header.ORDERID).toBe(11078);
    expect(result.lines[0].DISCOUNT).toBe(0.1);
    expect(result.totals).toEqual({ subtotal: 249.2, freight: 10, total: 259.2 });
  });

  it.each([
    [{ C: 0, E: 1, S: 1 }, 'Customer ALFKI does not exist'],
    [{ C: 1, E: 0, S: 1 }, 'The selected salesperson does not exist'],
    [{ C: 1, E: 1, S: 0 }, 'The selected shipper does not exist'],
  ])('rejects missing references %j', async (refs, message) => {
    const { pool, execute } = fakePool([refs]);
    await expect(orderEntryService.createOrder(pool, order())).rejects.toMatchObject({ statusCode: 400, message });
    expect(execute).toHaveBeenCalledOnce();
  });

  it('rejects unknown products before inserting anything', async () => {
    const { pool, execute } = fakePool(refsOk, [productsOk[0]]);
    await expect(orderEntryService.createOrder(pool, order())).rejects.toMatchObject({ statusCode: 400, message: 'Unknown product ID(s): 42' });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('rejects discontinued products before inserting anything', async () => {
    const { pool, execute } = fakePool(refsOk, [productsOk[0], { ...productsOk[1], DISCONTINUED: 1 }]);
    await expect(orderEntryService.createOrder(pool, order())).rejects.toMatchObject({
      statusCode: 400,
      message: 'Discontinued product(s) cannot be ordered: Singaporean Hokkien',
    });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('throws when the header insert returns no ORDERID', async () => {
    const { pool } = fakePool(refsOk, productsOk, []);
    await expect(orderEntryService.createOrder(pool, order())).rejects.toThrow('did not return an ORDERID');
  });

  it('removes the header when the line insert fails, so no partial order is left', async () => {
    const lineError = new Error('[SQL0545] check constraint');
    const { pool, execute } = fakePool(refsOk, productsOk, [{ ORDERID: 11078 }], lineError, [], []);

    await expect(orderEntryService.createOrder(pool, order())).rejects.toMatchObject({ statusCode: 400 });

    expect(sql(execute.mock.calls[4][0])).toBe('DELETE FROM NORTHWIND.ORDERDETAILS WHERE ORDERID = ?');
    expect(sql(execute.mock.calls[5][0])).toBe('DELETE FROM NORTHWIND.ORDERS WHERE ORDERID = ?');
    expect(execute.mock.calls[5][1]?.parameters).toEqual([11078]);
  });

  it('still reports the original error when cleanup also fails', async () => {
    const { pool } = fakePool(refsOk, productsOk, [{ ORDERID: 11078 }], new Error('[SQL0913] locked'), new Error('gone'));
    await expect(orderEntryService.createOrder(pool, order())).rejects.toMatchObject({ statusCode: 409 });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('cleanup failed'), expect.anything());
  });
});

describe('line amount SQL', () => {
  it('snaps the REAL discount to an exact 4-decimal fraction', () => {
    expect(DISCOUNT_EXACT).toBe('CAST(ROUND(d.DISCOUNT * 10000, 0) AS DECIMAL(5, 0)) * 0.0001');
  });

  it('only uses the discount through the exact expression, then rounds to cents', () => {
    expect(LINE_AMOUNT).toBe(`CAST(ROUND(d.UNITPRICE * d.QUANTITY * (1 - ${DISCOUNT_EXACT}), 2) AS DECIMAL(19, 2))`);
    expect(LINE_AMOUNT.replace(DISCOUNT_EXACT, '')).not.toContain('DISCOUNT');
  });

  it('recovers every 4-decimal discount exactly from its REAL value', () => {
    // Model of DISCOUNT_EXACT: the client sends discounts with 4 decimals and Db2 stores them as REAL
    for (let k = 0; k <= 10000; k++) {
      const stored = Math.fround(k / 10000);
      expect(Math.round(stored * 10000)).toBe(k); // multiplied in double precision
      expect(Math.round(Math.fround(stored * 10000))).toBe(k); // or in single precision
    }
  });

  it.each([
    ['getOrder', (pool: PoolType) => orderEntryService.getOrder(pool, 1), [[{ ORDERID: 1 }], []], 1],
    ['customerSummary', (pool: PoolType) => orderEntryService.customerSummary(pool, 'ALFKI'), [[{ CUSTOMERID: 'ALFKI' }], [{}]], 1],
    ['customerOrders', (pool: PoolType) => orderEntryService.customerOrders(pool, 'ALFKI', 1, 10), [[{ TOTAL: 0 }], []], 1],
    ['productHistory (stats)', (pool: PoolType) => orderEntryService.productHistory(pool, 1), [[{}], []], 0],
    ['productHistory (recent)', (pool: PoolType) => orderEntryService.productHistory(pool, 1), [[{}], []], 1],
  ] as const)('%s computes amounts with the exact expression', async (_name, call, results, callIndex) => {
    const { pool, execute } = fakePool(...(results as unknown as unknown[][]));
    await call(pool);
    const statement = execute.mock.calls[callIndex][0];
    expect(statement).toContain(LINE_AMOUNT);
    expect(statement.split(LINE_AMOUNT).join('')).not.toMatch(/\(\s*1\s*-\s*d\.DISCOUNT\s*\)/);
  });
});

describe('getOrder', () => {
  it('returns 404 for an unknown order', async () => {
    const { pool } = fakePool([]);
    await expect(orderEntryService.getOrder(pool, 1)).rejects.toMatchObject({ statusCode: 404, message: 'Order 1 not found' });
  });

  it('rounds the totals to cents', async () => {
    const { pool } = fakePool(
      [{ ORDERID: 1, FREIGHT: 0.1 }],
      [{ EXTENDEDPRICE: 0.1 }, { EXTENDEDPRICE: 0.2 }]
    );
    const { totals } = await orderEntryService.getOrder(pool, 1);
    expect(totals).toEqual({ subtotal: 0.3, freight: 0.1, total: 0.4 });
  });
});

describe('customerSummary', () => {
  it('returns 404 when the customer does not exist', async () => {
    const { pool } = fakePool([]);
    await expect(orderEntryService.customerSummary(pool, 'NOPE')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('defaults statistics for a customer with no orders', async () => {
    const { pool } = fakePool([{ CUSTOMERID: 'NEWCO', COMPANYNAME: 'New Co' }], [{ ORDERCOUNT: 0, OPENORDERS: 0, FIRSTORDER: null, LASTORDER: null, TOTALSALES: 0 }]);
    const { stats } = await orderEntryService.customerSummary(pool, 'NEWCO');
    expect(stats).toEqual({ orderCount: 0, openOrders: 0, firstOrder: null, lastOrder: null, totalSales: 0 });
  });
});

describe('customerOrders', () => {
  it('pages orders and totals subtotal plus freight', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 25 }], [{ ORDERID: 5, SUBTOTAL: '100.10', FREIGHT: '5.05', LINECOUNT: 2 }]);
    const result = await orderEntryService.customerOrders(pool, 'ALFKI', 2, 10);
    expect(result).toMatchObject({ total: 25, page: 2, limit: 10, totalPages: 3 });
    expect(result.data[0]).toMatchObject({ ORDERID: 5, SUBTOTAL: 100.1, FREIGHT: 5.05, TOTAL: 105.15, LINECOUNT: 2 });
    expect(sql(execute.mock.calls[1][0])).toContain('OFFSET 10 ROWS FETCH NEXT 10 ROWS ONLY');
  });

  it('caps the page size at 100', async () => {
    const { pool } = fakePool([{ TOTAL: 0 }], []);
    expect((await orderEntryService.customerOrders(pool, 'ALFKI', 1, 999)).limit).toBe(100);
  });
});

describe('searchProducts', () => {
  it('hides discontinued products by default', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await orderEntryService.searchProducts(pool, { page: 1, limit: 10 });
    expect(sql(execute.mock.calls[0][0])).toContain('WHERE p.DISCONTINUED = 0');
  });

  it('combines search, category and in-stock filters', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await orderEntryService.searchProducts(pool, { q: 'chai', categoryId: 1, includeDiscontinued: true, inStockOnly: true, page: 1, limit: 10 });
    const countSql = sql(execute.mock.calls[0][0]);
    expect(countSql).toContain('UPPER(p.PRODUCTNAME) LIKE ?');
    expect(countSql).toContain('p.CATEGORYID = ?');
    expect(countSql).toContain('p.UNITSINSTOCK > 0');
    expect(countSql).not.toContain('DISCONTINUED = 0');
    expect(execute.mock.calls[0][1]?.parameters).toEqual(['%CHAI%', '%CHAI%', '%CHAI%', 'chai', 1]);
  });

  it('maps DISCONTINUED to a boolean', async () => {
    const { pool } = fakePool([{ TOTAL: 1 }], [{ PRODUCTID: 1, PRODUCTNAME: 'Chai', DISCONTINUED: 1 }]);
    const { data } = await orderEntryService.searchProducts(pool, { page: 1, limit: 10, includeDiscontinued: true });
    expect(data[0]).toMatchObject({ PRODUCTID: 1, DISCONTINUED: true, UNITPRICE: 0 });
  });
});

describe('customerFavourites', () => {
  it('maps rows and flags discontinued products', async () => {
    const { pool } = fakePool([{ PRODUCTID: '11', PRODUCTNAME: 'Queso ', UNITPRICE: '21', DISCONTINUED: 1, TIMESORDERED: 3, TOTALQTY: 40 }]);
    const [fav] = await orderEntryService.customerFavourites(pool, 'ALFKI');
    expect(fav).toMatchObject({ PRODUCTID: 11, PRODUCTNAME: 'Queso', UNITPRICE: 21, DISCONTINUED: true, TIMESORDERED: 3, TOTALQTY: 40 });
  });
});

describe('productHistory', () => {
  it('returns zeroed stats for a product never ordered', async () => {
    const { pool } = fakePool([{ ORDERCOUNT: 0, TOTALQTY: 0, TOTALSALES: 0, LASTORDERED: null }], []);
    expect(await orderEntryService.productHistory(pool, 99)).toEqual({
      stats: { orderCount: 0, totalQty: 0, totalSales: 0, lastOrdered: null },
      recent: [],
    });
  });
});
