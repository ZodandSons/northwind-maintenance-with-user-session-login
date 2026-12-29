import { beforeEach, describe, expect, it, vi } from 'vitest';
import { run, tableService } from '../src/services/tableService.js';
import { getTableDef } from '../src/models/tableDefinitions.js';
import type { AppError } from '../src/middleware/errorHandler.js';
import { fakePool, sql } from './helpers.js';

const def = (key: string) => getTableDef(key)!;
const params = (execute: ReturnType<typeof fakePool>['execute'], call = 0) => execute.mock.calls[call][1]?.parameters;
const stmt = (execute: ReturnType<typeof fakePool>['execute'], call = 0) => sql(execute.mock.calls[call][0]);

beforeEach(() => {
  delete process.env.IBMI_LIBRARY;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('run', () => {
  it('passes parameters when there are any', async () => {
    const { pool, execute } = fakePool([{ A: 1 }]);
    expect(await run(pool, 'SELECT ?', [1])).toEqual([{ A: 1 }]);
    expect(execute).toHaveBeenCalledWith('SELECT ?', { parameters: [1] });
  });

  it('omits the options object when there are no parameters', async () => {
    const { pool, execute } = fakePool([]);
    await run(pool, 'SELECT 1');
    expect(execute).toHaveBeenCalledWith('SELECT 1');
  });

  it('returns [] when the result has no data', async () => {
    const execute = vi.fn().mockResolvedValue({});
    expect(await run({ execute } as never, 'X')).toEqual([]);
  });

  it('translates Db2 errors', async () => {
    const { pool } = fakePool(new Error('[SQL0803] Duplicate key'));
    await expect(run(pool, 'INSERT')).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('mapRow', () => {
  it('converts Db2 values to API values by column type', () => {
    const row = tableService.mapRow(def('orderdetails'), {
      ORDERID: '10248', PRODUCTID: 11, UNITPRICE: '14.0000', QUANTITY: 12, DISCOUNT: 0.15000000596,
    });
    expect(row).toEqual({ ORDERID: 10248, PRODUCTID: 11, UNITPRICE: 14, QUANTITY: 12, DISCOUNT: 0.15 });
  });

  it('trims trailing blanks from CHAR columns only', () => {
    const row = tableService.mapRow(def('customers'), { CUSTOMERID: 'ALFKI', COMPANYNAME: 'Alfreds  ' });
    expect(row.COMPANYNAME).toBe('Alfreds  ');
    expect(tableService.mapRow(def('region'), { REGIONDESCRIPTION: 'Eastern   ' }).REGIONDESCRIPTION).toBe('Eastern');
  });

  it('maps booleans, null booleans and dates', () => {
    const p = tableService.mapRow(def('products'), { DISCONTINUED: 1 });
    expect(p.DISCONTINUED).toBe(true);
    expect(tableService.mapRow(def('agentguidance'), { GLOBAL: null }).GLOBAL).toBe(false);
    expect(tableService.mapRow(def('orders'), { ORDERDATE: '2026-12-29 ', SHIPPEDDATE: null })).toEqual({ ORDERDATE: '2026-12-29', SHIPPEDDATE: null });
  });

  it('skips columns missing from the row', () => {
    expect(Object.keys(tableService.mapRow(def('customers'), { CUSTOMERID: 'X' }))).toEqual(['CUSTOMERID']);
  });
});

describe('parseKey', () => {
  it('coerces numeric keys and accepts lower-case names', () => {
    expect(tableService.parseKey(def('orderdetails'), { orderid: '10248', PRODUCTID: '11' })).toEqual({ ORDERID: 10248, PRODUCTID: 11 });
  });

  it('keeps character keys as strings', () => {
    expect(tableService.parseKey(def('customers'), { CUSTOMERID: 'ALFKI' })).toEqual({ CUSTOMERID: 'ALFKI' });
  });

  it('rejects a missing key part with 400', () => {
    expect(() => tableService.parseKey(def('orderdetails'), { ORDERID: '1' })).toThrow('Missing key value: Product');
  });

  it('rejects a non-numeric numeric key with 400', () => {
    try {
      tableService.parseKey(def('orders'), { ORDERID: 'abc' });
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).statusCode).toBe(400);
      expect((e as Error).message).toBe('Order ID must be a number');
    }
  });
});

describe('list', () => {
  it('pages results and reports totals', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 45 }], [{ SHIPPERID: 1, COMPANYNAME: 'Speedy', PHONE: null }]);
    const result = await tableService.list(pool, def('shippers'), { page: 3, limit: 20 });
    expect(result).toMatchObject({ total: 45, page: 3, limit: 20, totalPages: 3 });
    expect(result.data).toEqual([{ SHIPPERID: 1, COMPANYNAME: 'Speedy', PHONE: null }]);
    expect(stmt(execute, 0)).toBe('SELECT COUNT(*) AS TOTAL FROM NORTHWIND."SHIPPERS"');
    expect(stmt(execute, 1)).toContain('OFFSET 40 ROWS FETCH NEXT 20 ROWS ONLY');
  });

  it('clamps page and limit', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    const result = await tableService.list(pool, def('shippers'), { page: -5, limit: 10_000 });
    expect(result).toMatchObject({ page: 1, limit: 500, totalPages: 1 });
    expect(stmt(execute, 1)).toContain('OFFSET 0 ROWS FETCH NEXT 500 ROWS ONLY');
  });

  it('applies exact-match filters, ignoring unknown, CLOB and empty filters', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await tableService.list(pool, def('orderdetails'), { page: 1, limit: 10, filters: { orderid: '10248', NOPE: 'x', PRODUCTID: '' } });
    expect(stmt(execute, 0)).toContain('WHERE "ORDERID" = ?');
    expect(params(execute, 0)).toEqual([10248]);
  });

  it('searches text columns case-insensitively and numeric keys as text', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await tableService.list(pool, def('shippers'), { page: 1, limit: 10, search: ' speedy ' });
    expect(stmt(execute, 0)).toContain('(VARCHAR("SHIPPERID") LIKE ? OR UPPER("COMPANYNAME") LIKE ? OR UPPER("PHONE") LIKE ?)');
    expect(params(execute, 0)).toEqual(['%speedy%', '%SPEEDY%', '%SPEEDY%']);
  });

  it('sorts by a requested column with the primary key as tie-break', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await tableService.list(pool, def('customers'), { page: 1, limit: 10, sort: 'city', dir: 'desc' });
    expect(stmt(execute, 1)).toContain('ORDER BY "CITY" DESC, "CUSTOMERID"');
  });

  it('falls back to the default order for unknown or CLOB sort columns', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], [], [{ TOTAL: 0 }], []);
    await tableService.list(pool, def('orders'), { page: 1, limit: 10, sort: 'DROP TABLE' });
    await tableService.list(pool, def('categories'), { page: 1, limit: 10, sort: 'DESCRIPTION' });
    expect(stmt(execute, 1)).toContain('ORDER BY "ORDERID" DESC');
    expect(stmt(execute, 3)).toContain('ORDER BY "CATEGORYID"');
  });

  it('selects only listed columns, with dates as ISO text', async () => {
    const { pool, execute } = fakePool([{ TOTAL: 0 }], []);
    await tableService.list(pool, def('orders'), { page: 1, limit: 10 });
    const select = stmt(execute, 1);
    expect(select).toContain('CHAR("ORDERDATE", ISO) AS "ORDERDATE"');
    expect(select).not.toContain('"SHIPADDRESS"');
  });
});

describe('create', () => {
  it('reads back identity keys with FINAL TABLE', async () => {
    const { pool, execute } = fakePool([{ SHIPPERID: 7 }], [{ SHIPPERID: 7, COMPANYNAME: 'New', PHONE: null }]);
    const created = await tableService.create(pool, def('shippers'), { COMPANYNAME: 'New', PHONE: null });
    expect(created).toEqual({ SHIPPERID: 7, COMPANYNAME: 'New', PHONE: null });
    expect(stmt(execute, 0)).toBe('SELECT "SHIPPERID" FROM FINAL TABLE (INSERT INTO NORTHWIND."SHIPPERS" ("COMPANYNAME", "PHONE") VALUES (?, ?))');
    expect(params(execute, 1)).toEqual([7]);
  });

  it('uses the supplied key for non-identity tables', async () => {
    const { pool, execute } = fakePool([], [{ REGIONID: 5, REGIONDESCRIPTION: 'North' }]);
    await tableService.create(pool, def('region'), { REGIONID: 5, REGIONDESCRIPTION: 'North' });
    expect(stmt(execute, 0)).toMatch(/^INSERT INTO NORTHWIND."REGION"/);
    expect(params(execute, 1)).toEqual([5]);
  });

  it('generates a UUID for a blank autoUuid key', async () => {
    const { pool, execute } = fakePool([], [{ ID: 'x', GUIDANCE: 'g', GLOBAL: 0 }]);
    await tableService.create(pool, def('agentguidance'), { ID: '', GUIDANCE: 'g', GLOBAL: 0 });
    const [id] = params(execute, 0)!;
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(params(execute, 1)).toEqual([id]);
  });

  it('throws when the insert returns no key', async () => {
    const { pool } = fakePool([]);
    await expect(tableService.create(pool, def('shippers'), { COMPANYNAME: 'X' })).rejects.toThrow('returned no key');
  });
});

describe('update', () => {
  it('returns null and runs no UPDATE when the record does not exist', async () => {
    const { pool, execute } = fakePool([]);
    expect(await tableService.update(pool, def('customers'), { CUSTOMERID: 'NOPE' }, { CITY: 'X' })).toBeNull();
    expect(execute).toHaveBeenCalledOnce();
  });

  it('updates only supplied non-key columns', async () => {
    const { pool, execute } = fakePool([{ CUSTOMERID: 'ALFKI' }], [], [{ CUSTOMERID: 'ALFKI', CITY: 'Berlin' }]);
    await tableService.update(pool, def('customers'), { CUSTOMERID: 'ALFKI' }, { CUSTOMERID: 'HACK', CITY: 'Berlin', PHONE: null });
    expect(stmt(execute, 1)).toBe('UPDATE NORTHWIND."CUSTOMERS" SET "CITY" = ?, "PHONE" = ? WHERE "CUSTOMERID" = ?');
    expect(params(execute, 1)).toEqual(['Berlin', null, 'ALFKI']);
  });
});

describe('delete', () => {
  it('returns false when the record does not exist', async () => {
    const { pool, execute } = fakePool([]);
    expect(await tableService.delete(pool, def('region'), { REGIONID: 9 })).toBe(false);
    expect(execute).toHaveBeenCalledOnce();
  });

  it('deletes by composite key', async () => {
    const { pool, execute } = fakePool([{ ORDERID: 1, PRODUCTID: 2 }], []);
    expect(await tableService.delete(pool, def('orderdetails'), { ORDERID: 1, PRODUCTID: 2 })).toBe(true);
    expect(stmt(execute, 1)).toBe('DELETE FROM NORTHWIND."ORDERDETAILS" WHERE "ORDERID" = ? AND "PRODUCTID" = ?');
    expect(params(execute, 1)).toEqual([1, 2]);
  });
});

describe('lookup', () => {
  it('rejects tables without a lookup', async () => {
    await expect(tableService.lookup(fakePool().pool, def('orderdetails'))).rejects.toMatchObject({ statusCode: 400 });
  });

  it('returns trimmed value/label pairs', async () => {
    const { pool } = fakePool([{ VALUE: 'ALFKI', LABEL: ' ALFKI - Alfreds ' }]);
    expect(await tableService.lookup(pool, def('customers'))).toEqual([{ value: 'ALFKI', label: 'ALFKI - Alfreds' }]);
  });

  it('returns numeric values for numeric keys', async () => {
    const { pool } = fakePool([{ VALUE: '3', LABEL: 'Federal' }]);
    expect(await tableService.lookup(pool, def('shippers'))).toEqual([{ value: 3, label: 'Federal' }]);
  });
});

describe('nextKey', () => {
  it('suggests MAX + 1 for suggestNext keys', async () => {
    const { pool } = fakePool([{ NEXTKEY: 10 }]);
    expect(await tableService.nextKey(pool, def('employees'))).toBe(10);
  });

  it('returns null for other tables without querying', async () => {
    const { pool, execute } = fakePool();
    expect(await tableService.nextKey(pool, def('customers'))).toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('counts', () => {
  it('counts all tables in one statement', async () => {
    const { pool, execute } = fakePool([{ K: 'customers ', N: '91' }, { K: 'orders', N: 830 }]);
    expect(await tableService.counts(pool)).toEqual({ customers: 91, orders: 830 });
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0][0].match(/UNION ALL/g)).toHaveLength(13);
  });
});
