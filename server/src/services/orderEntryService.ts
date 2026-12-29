import { PoolType, getLibrary } from '../config/database.js';
import { getTableDef } from '../models/tableDefinitions.js';
import { OrderEntry } from '../models/orderEntry.js';
import { httpError } from '../middleware/dbErrors.js';
import { PaginatedResponse, SqlValue, run, tableService } from './tableService.js';

/**
 * DISCOUNT is a REAL (0.35 is stored as 0.3499999940…). Snap it to an exact
 * 4-decimal fraction — ROUND(× 10000) gives a whole number, then × 0.0001 is
 * DECIMAL(10, 4) — so the rest of the calculation stays in exact decimal
 * arithmetic instead of floating point.
 */
export const DISCOUNT_EXACT = 'CAST(ROUND(d.DISCOUNT * 10000, 0) AS DECIMAL(5, 0)) * 0.0001';

/**
 * Extended line amount: price × qty × (1 − discount), rounded half up to cents.
 * Exact decimal throughout: DECIMAL(19,4) × SMALLINT × DECIMAL(16,4) is
 * DECIMAL(31,8), so 1.005 rounds to 1.01 as it does on the Order Entry screen.
 */
export const LINE_AMOUNT = `CAST(ROUND(d.UNITPRICE * d.QUANTITY * (1 - ${DISCOUNT_EXACT}), 2) AS DECIMAL(19, 2))`;

type Row = Record<string, unknown>;

const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v).trim());
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function page(p: number, l: number) {
  const pageNo = Math.max(1, Math.floor(p) || 1);
  const limit = Math.min(100, Math.max(1, Math.floor(l) || 10));
  return { pageNo, limit, offset: (pageNo - 1) * limit };
}

/**
 * Queries and transactions behind the Order Entry panel and the customer /
 * product inquiry screens.
 */
export class OrderEntryService {
  private t(table: string): string {
    return `${getLibrary()}.${table}`;
  }

  // ─────────────────────────── Customers ───────────────────────────

  async customerSummary(pool: PoolType, customerId: string) {
    const customer = await tableService.findByKey(pool, getTableDef('customers')!, { CUSTOMERID: customerId });
    if (!customer) throw httpError(404, 'Customer not found');

    const [stats] = await run<Row>(
      pool,
      `SELECT COUNT(*) AS ORDERCOUNT,
              COALESCE(SUM(CASE WHEN o.SHIPPEDDATE IS NULL THEN 1 ELSE 0 END), 0) AS OPENORDERS,
              CHAR(MIN(o.ORDERDATE), ISO) AS FIRSTORDER,
              CHAR(MAX(o.ORDERDATE), ISO) AS LASTORDER,
              COALESCE(SUM(t.SUBTOTAL), 0) AS TOTALSALES
         FROM ${this.t('ORDERS')} o
         LEFT JOIN (SELECT d.ORDERID, SUM(${LINE_AMOUNT}) AS SUBTOTAL
                      FROM ${this.t('ORDERDETAILS')} d
                     GROUP BY d.ORDERID) t ON t.ORDERID = o.ORDERID
        WHERE o.CUSTOMERID = ?`,
      [customerId]
    );

    return {
      customer,
      stats: {
        orderCount: num(stats?.ORDERCOUNT) ?? 0,
        openOrders: num(stats?.OPENORDERS) ?? 0,
        firstOrder: str(stats?.FIRSTORDER),
        lastOrder: str(stats?.LASTORDER),
        totalSales: num(stats?.TOTALSALES) ?? 0,
      },
    };
  }

  async customerOrders(pool: PoolType, customerId: string, p: number, l: number): Promise<PaginatedResponse<Row>> {
    const { pageNo, limit, offset } = page(p, l);
    const [count] = await run<Row>(pool, `SELECT COUNT(*) AS TOTAL FROM ${this.t('ORDERS')} WHERE CUSTOMERID = ?`, [customerId]);
    const total = num(count?.TOTAL) ?? 0;

    const rows = await run<Row>(
      pool,
      `SELECT o.ORDERID,
              CHAR(o.ORDERDATE, ISO) AS ORDERDATE,
              CHAR(o.REQUIREDDATE, ISO) AS REQUIREDDATE,
              CHAR(o.SHIPPEDDATE, ISO) AS SHIPPEDDATE,
              o.FREIGHT,
              s.COMPANYNAME AS SHIPPERNAME,
              TRIM(e.FIRSTNAME) || ' ' || TRIM(e.LASTNAME) AS EMPLOYEENAME,
              COALESCE((SELECT SUM(${LINE_AMOUNT}) FROM ${this.t('ORDERDETAILS')} d WHERE d.ORDERID = o.ORDERID), 0) AS SUBTOTAL,
              (SELECT COUNT(*) FROM ${this.t('ORDERDETAILS')} d WHERE d.ORDERID = o.ORDERID) AS LINECOUNT
         FROM ${this.t('ORDERS')} o
         LEFT JOIN ${this.t('SHIPPERS')} s ON s.SHIPPERID = o.SHIPVIA
         LEFT JOIN ${this.t('EMPLOYEES')} e ON e.EMPLOYEEID = o.EMPLOYEEID
        WHERE o.CUSTOMERID = ?
        ORDER BY o.ORDERDATE DESC, o.ORDERID DESC
        OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY`,
      [customerId]
    );

    return {
      data: rows.map((r) => {
        const subtotal = num(r.SUBTOTAL) ?? 0;
        const freight = num(r.FREIGHT) ?? 0;
        return {
          ORDERID: num(r.ORDERID),
          ORDERDATE: str(r.ORDERDATE),
          REQUIREDDATE: str(r.REQUIREDDATE),
          SHIPPEDDATE: str(r.SHIPPEDDATE),
          SHIPPERNAME: str(r.SHIPPERNAME),
          EMPLOYEENAME: str(r.EMPLOYEENAME),
          LINECOUNT: num(r.LINECOUNT) ?? 0,
          SUBTOTAL: subtotal,
          FREIGHT: freight,
          TOTAL: Math.round((subtotal + freight) * 100) / 100,
        };
      }),
      total,
      page: pageNo,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** The customer's most frequently ordered products — for quick re-ordering. */
  async customerFavourites(pool: PoolType, customerId: string) {
    const rows = await run<Row>(
      pool,
      `SELECT d.PRODUCTID, p.PRODUCTNAME, p.QUANTITYPERUNIT, p.UNITPRICE, p.UNITSINSTOCK, p.DISCONTINUED,
              COUNT(DISTINCT d.ORDERID) AS TIMESORDERED,
              SUM(d.QUANTITY) AS TOTALQTY,
              CHAR(MAX(o.ORDERDATE), ISO) AS LASTORDERED
         FROM ${this.t('ORDERDETAILS')} d
         JOIN ${this.t('ORDERS')} o ON o.ORDERID = d.ORDERID
         JOIN ${this.t('PRODUCTS')} p ON p.PRODUCTID = d.PRODUCTID
        WHERE o.CUSTOMERID = ?
        GROUP BY d.PRODUCTID, p.PRODUCTNAME, p.QUANTITYPERUNIT, p.UNITPRICE, p.UNITSINSTOCK, p.DISCONTINUED
        ORDER BY TIMESORDERED DESC, TOTALQTY DESC
        FETCH FIRST 10 ROWS ONLY`,
      [customerId]
    );
    return rows.map((r) => ({
      PRODUCTID: num(r.PRODUCTID),
      PRODUCTNAME: str(r.PRODUCTNAME),
      QUANTITYPERUNIT: str(r.QUANTITYPERUNIT),
      UNITPRICE: num(r.UNITPRICE) ?? 0,
      UNITSINSTOCK: num(r.UNITSINSTOCK) ?? 0,
      DISCONTINUED: num(r.DISCONTINUED) === 1,
      TIMESORDERED: num(r.TIMESORDERED) ?? 0,
      TOTALQTY: num(r.TOTALQTY) ?? 0,
      LASTORDERED: str(r.LASTORDERED),
    }));
  }

  // ──────────────────────────── Orders ────────────────────────────

  async getOrder(pool: PoolType, orderId: number) {
    const [h] = await run<Row>(
      pool,
      `SELECT o.ORDERID, o.CUSTOMERID, c.COMPANYNAME AS CUSTOMERNAME,
              o.EMPLOYEEID, TRIM(e.FIRSTNAME) || ' ' || TRIM(e.LASTNAME) AS EMPLOYEENAME,
              CHAR(o.ORDERDATE, ISO) AS ORDERDATE,
              CHAR(o.REQUIREDDATE, ISO) AS REQUIREDDATE,
              CHAR(o.SHIPPEDDATE, ISO) AS SHIPPEDDATE,
              o.SHIPVIA, s.COMPANYNAME AS SHIPPERNAME, o.FREIGHT,
              o.SHIPNAME, o.SHIPADDRESS, o.SHIPCITY, o.SHIPREGION, o.SHIPPOSTALCODE, o.SHIPCOUNTRY
         FROM ${this.t('ORDERS')} o
         LEFT JOIN ${this.t('CUSTOMERS')} c ON c.CUSTOMERID = o.CUSTOMERID
         LEFT JOIN ${this.t('EMPLOYEES')} e ON e.EMPLOYEEID = o.EMPLOYEEID
         LEFT JOIN ${this.t('SHIPPERS')} s ON s.SHIPPERID = o.SHIPVIA
        WHERE o.ORDERID = ?`,
      [orderId]
    );
    if (!h) throw httpError(404, `Order ${orderId} not found`);

    const lineRows = await run<Row>(
      pool,
      `SELECT d.PRODUCTID, p.PRODUCTNAME, p.QUANTITYPERUNIT, p.UNITPRICE AS LISTPRICE,
              p.UNITSINSTOCK, p.DISCONTINUED,
              d.UNITPRICE, d.QUANTITY, d.DISCOUNT, ${LINE_AMOUNT} AS EXTENDEDPRICE
         FROM ${this.t('ORDERDETAILS')} d
         LEFT JOIN ${this.t('PRODUCTS')} p ON p.PRODUCTID = d.PRODUCTID
        WHERE d.ORDERID = ?
        ORDER BY p.PRODUCTNAME`,
      [orderId]
    );

    const lines = lineRows.map((r) => ({
      PRODUCTID: num(r.PRODUCTID),
      PRODUCTNAME: str(r.PRODUCTNAME),
      QUANTITYPERUNIT: str(r.QUANTITYPERUNIT),
      LISTPRICE: num(r.LISTPRICE) ?? 0,
      UNITSINSTOCK: num(r.UNITSINSTOCK) ?? 0,
      DISCONTINUED: num(r.DISCONTINUED) === 1,
      UNITPRICE: num(r.UNITPRICE) ?? 0,
      QUANTITY: num(r.QUANTITY) ?? 0,
      DISCOUNT: Math.round((num(r.DISCOUNT) ?? 0) * 10000) / 10000, // REAL → tidy fraction
      EXTENDEDPRICE: num(r.EXTENDEDPRICE) ?? 0,
    }));
    const subtotal = Math.round(lines.reduce((s, l) => s + l.EXTENDEDPRICE, 0) * 100) / 100;
    const freight = num(h.FREIGHT) ?? 0;

    return {
      header: {
        ORDERID: num(h.ORDERID),
        CUSTOMERID: str(h.CUSTOMERID),
        CUSTOMERNAME: str(h.CUSTOMERNAME),
        EMPLOYEEID: num(h.EMPLOYEEID),
        EMPLOYEENAME: str(h.EMPLOYEENAME),
        ORDERDATE: str(h.ORDERDATE),
        REQUIREDDATE: str(h.REQUIREDDATE),
        SHIPPEDDATE: str(h.SHIPPEDDATE),
        SHIPVIA: num(h.SHIPVIA),
        SHIPPERNAME: str(h.SHIPPERNAME),
        FREIGHT: freight,
        SHIPNAME: str(h.SHIPNAME),
        SHIPADDRESS: str(h.SHIPADDRESS),
        SHIPCITY: str(h.SHIPCITY),
        SHIPREGION: str(h.SHIPREGION),
        SHIPPOSTALCODE: str(h.SHIPPOSTALCODE),
        SHIPCOUNTRY: str(h.SHIPCOUNTRY),
      },
      lines,
      totals: { subtotal, freight, total: Math.round((subtotal + freight) * 100) / 100 },
    };
  }

  /**
   * Creates an order header and its lines.
   *
   * Mapepire runs each statement with auto-commit, so the header and lines are
   * written by two statements. If the line insert fails, the header (and any
   * lines) are removed again so no partial order is left behind.
   */
  async createOrder(pool: PoolType, order: OrderEntry) {
    // Customer, employee and shipper must exist
    const [refs] = await run<Row>(
      pool,
      `SELECT (SELECT COUNT(*) FROM ${this.t('CUSTOMERS')} WHERE CUSTOMERID = ?) AS C,
              (SELECT COUNT(*) FROM ${this.t('EMPLOYEES')} WHERE EMPLOYEEID = ?) AS E,
              (SELECT COUNT(*) FROM ${this.t('SHIPPERS')} WHERE SHIPPERID = ?) AS S
         FROM SYSIBM.SYSDUMMY1`,
      [order.CUSTOMERID, order.EMPLOYEEID, order.SHIPVIA]
    );
    if (!num(refs?.C)) throw httpError(400, `Customer ${order.CUSTOMERID} does not exist`);
    if (!num(refs?.E)) throw httpError(400, 'The selected salesperson does not exist');
    if (!num(refs?.S)) throw httpError(400, 'The selected shipper does not exist');

    // Products must exist and must not be discontinued
    const ids = order.lines.map((l) => l.PRODUCTID);
    const products = await run<Row>(
      pool,
      `SELECT PRODUCTID, PRODUCTNAME, DISCONTINUED FROM ${this.t('PRODUCTS')}
        WHERE PRODUCTID IN (${ids.map(() => '?').join(', ')})`,
      ids
    );
    const found = new Map(products.map((p) => [Number(p.PRODUCTID), p]));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length) throw httpError(400, `Unknown product ID(s): ${missing.join(', ')}`);
    const discontinued = products.filter((p) => Number(p.DISCONTINUED) === 1).map((p) => str(p.PRODUCTNAME));
    if (discontinued.length) throw httpError(400, `Discontinued product(s) cannot be ordered: ${discontinued.join(', ')}`);

    // 1. Header — Db2 generates ORDERID
    const headerCols = [
      'CUSTOMERID', 'EMPLOYEEID', 'ORDERDATE', 'REQUIREDDATE', 'SHIPVIA', 'FREIGHT',
      'SHIPNAME', 'SHIPADDRESS', 'SHIPCITY', 'SHIPREGION', 'SHIPPOSTALCODE', 'SHIPCOUNTRY',
    ] as const;
    const [created] = await run<Row>(
      pool,
      `SELECT ORDERID FROM FINAL TABLE (
         INSERT INTO ${this.t('ORDERS')} (${headerCols.join(', ')})
         VALUES (${headerCols.map(() => '?').join(', ')}))`,
      headerCols.map((c) => order[c] as SqlValue)
    );
    const orderId = num(created?.ORDERID);
    if (!orderId) throw new Error('Order insert did not return an ORDERID');

    // 2. Lines — one multi-row insert
    try {
      const params: SqlValue[] = [];
      for (const l of order.lines) params.push(orderId, l.PRODUCTID, l.UNITPRICE, l.QUANTITY, l.DISCOUNT);
      await run(
        pool,
        `INSERT INTO ${this.t('ORDERDETAILS')} (ORDERID, PRODUCTID, UNITPRICE, QUANTITY, DISCOUNT)
         VALUES ${order.lines.map(() => '(?, ?, ?, ?, ?)').join(', ')}`,
        params
      );
    } catch (error) {
      console.error(`Order ${orderId}: line insert failed, removing header`);
      try {
        await run(pool, `DELETE FROM ${this.t('ORDERDETAILS')} WHERE ORDERID = ?`, [orderId]);
        await run(pool, `DELETE FROM ${this.t('ORDERS')} WHERE ORDERID = ?`, [orderId]);
      } catch (cleanupError) {
        console.error(`Order ${orderId}: cleanup failed — remove it manually`, cleanupError);
      }
      throw error;
    }

    return this.getOrder(pool, orderId);
  }

  // ─────────────────────────── Products ───────────────────────────

  async searchProducts(
    pool: PoolType,
    opts: { q?: string; categoryId?: number; includeDiscontinued?: boolean; inStockOnly?: boolean; page: number; limit: number }
  ): Promise<PaginatedResponse<Row>> {
    const { pageNo, limit, offset } = page(opts.page, opts.limit);
    const where: string[] = [];
    const params: SqlValue[] = [];

    const search = opts.q?.trim();
    if (search) {
      const pattern = `%${search.toUpperCase()}%`;
      where.push(`(UPPER(p.PRODUCTNAME) LIKE ? OR UPPER(s.COMPANYNAME) LIKE ? OR UPPER(c.CATEGORYNAME) LIKE ? OR VARCHAR(p.PRODUCTID) = ?)`);
      params.push(pattern, pattern, pattern, search);
    }
    if (opts.categoryId) {
      where.push('p.CATEGORYID = ?');
      params.push(opts.categoryId);
    }
    if (!opts.includeDiscontinued) where.push('p.DISCONTINUED = 0');
    if (opts.inStockOnly) where.push('p.UNITSINSTOCK > 0');

    const from = `FROM ${this.t('PRODUCTS')} p
                  LEFT JOIN ${this.t('CATEGORIES')} c ON c.CATEGORYID = p.CATEGORYID
                  LEFT JOIN ${this.t('SUPPLIERS')} s ON s.SUPPLIERID = p.SUPPLIERID
                  ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;

    const [count] = await run<Row>(pool, `SELECT COUNT(*) AS TOTAL ${from}`, params);
    const total = num(count?.TOTAL) ?? 0;

    const rows = await run<Row>(
      pool,
      `SELECT p.PRODUCTID, p.PRODUCTNAME, p.QUANTITYPERUNIT, p.UNITPRICE, p.UNITSINSTOCK, p.UNITSONORDER,
              p.REORDERLEVEL, p.DISCONTINUED, p.CATEGORYID, c.CATEGORYNAME, p.SUPPLIERID, s.COMPANYNAME AS SUPPLIERNAME
         ${from}
        ORDER BY p.PRODUCTNAME
        OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY`,
      params
    );

    return {
      data: rows.map((r) => ({
        PRODUCTID: num(r.PRODUCTID),
        PRODUCTNAME: str(r.PRODUCTNAME),
        QUANTITYPERUNIT: str(r.QUANTITYPERUNIT),
        UNITPRICE: num(r.UNITPRICE) ?? 0,
        UNITSINSTOCK: num(r.UNITSINSTOCK) ?? 0,
        UNITSONORDER: num(r.UNITSONORDER) ?? 0,
        REORDERLEVEL: num(r.REORDERLEVEL) ?? 0,
        DISCONTINUED: num(r.DISCONTINUED) === 1,
        CATEGORYID: num(r.CATEGORYID),
        CATEGORYNAME: str(r.CATEGORYNAME),
        SUPPLIERID: num(r.SUPPLIERID),
        SUPPLIERNAME: str(r.SUPPLIERNAME),
      })),
      total,
      page: pageNo,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** Sales history for one product: totals plus the most recent orders containing it. */
  async productHistory(pool: PoolType, productId: number) {
    const [stats] = await run<Row>(
      pool,
      `SELECT COUNT(DISTINCT d.ORDERID) AS ORDERCOUNT, COALESCE(SUM(d.QUANTITY), 0) AS TOTALQTY,
              COALESCE(SUM(${LINE_AMOUNT}), 0) AS TOTALSALES, CHAR(MAX(o.ORDERDATE), ISO) AS LASTORDERED
         FROM ${this.t('ORDERDETAILS')} d
         JOIN ${this.t('ORDERS')} o ON o.ORDERID = d.ORDERID
        WHERE d.PRODUCTID = ?`,
      [productId]
    );
    const recent = await run<Row>(
      pool,
      `SELECT d.ORDERID, CHAR(o.ORDERDATE, ISO) AS ORDERDATE, o.CUSTOMERID, c.COMPANYNAME AS CUSTOMERNAME,
              d.QUANTITY, d.UNITPRICE, d.DISCOUNT, ${LINE_AMOUNT} AS EXTENDEDPRICE
         FROM ${this.t('ORDERDETAILS')} d
         JOIN ${this.t('ORDERS')} o ON o.ORDERID = d.ORDERID
         LEFT JOIN ${this.t('CUSTOMERS')} c ON c.CUSTOMERID = o.CUSTOMERID
        WHERE d.PRODUCTID = ?
        ORDER BY o.ORDERDATE DESC, d.ORDERID DESC
        FETCH FIRST 10 ROWS ONLY`,
      [productId]
    );
    return {
      stats: {
        orderCount: num(stats?.ORDERCOUNT) ?? 0,
        totalQty: num(stats?.TOTALQTY) ?? 0,
        totalSales: num(stats?.TOTALSALES) ?? 0,
        lastOrdered: str(stats?.LASTORDERED),
      },
      recent: recent.map((r) => ({
        ORDERID: num(r.ORDERID),
        ORDERDATE: str(r.ORDERDATE),
        CUSTOMERID: str(r.CUSTOMERID),
        CUSTOMERNAME: str(r.CUSTOMERNAME),
        QUANTITY: num(r.QUANTITY) ?? 0,
        UNITPRICE: num(r.UNITPRICE) ?? 0,
        DISCOUNT: Math.round((num(r.DISCOUNT) ?? 0) * 10000) / 10000,
        EXTENDEDPRICE: num(r.EXTENDEDPRICE) ?? 0,
      })),
    };
  }
}

export const orderEntryService = new OrderEntryService();
