import { randomUUID } from 'node:crypto';
import type { BindingValue } from '@ibm/mapepire-js';
import { PoolType, getLibrary } from '../config/database.js';
import {
  ColumnDef,
  TableDef,
  TABLES,
  isListed,
  isSearchable,
  pkColumns,
  q,
} from '../models/tableDefinitions.js';
import { httpError, translateDbError } from '../middleware/dbErrors.js';

export type SqlValue = string | number | null;
export type DbRecord = Record<string, string | number | boolean | null>;
export type KeyValues = Record<string, SqlValue>;

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ListOptions {
  page: number;
  limit: number;
  search?: string;
  /** Exact-match filters, keyed by column name */
  filters?: Record<string, string>;
  sort?: string;
  dir?: 'asc' | 'desc';
}

export interface LookupItem {
  value: string | number;
  label: string;
}

const NUMERIC_TYPES = new Set(['integer', 'smallint', 'decimal', 'money', 'real', 'percent', 'boolean']);

export function isNumeric(col: ColumnDef): boolean {
  return NUMERIC_TYPES.has(col.type);
}

/**
 * Executes a statement and translates Db2 errors into friendly API errors.
 */
export async function run<T = Record<string, unknown>>(
  pool: PoolType,
  sql: string,
  parameters: SqlValue[] = []
): Promise<T[]> {
  try {
    // Mapepire's BindingValue type omits null, but parameters are sent to the
    // server as JSON and a null binds as SQL NULL — which nullable columns need.
    const result = parameters.length
      ? await pool.execute<T>(sql, { parameters: parameters as BindingValue[] })
      : await pool.execute<T>(sql);
    return (result.data ?? []) as T[];
  } catch (error) {
    throw translateDbError(error);
  }
}

/** Generic CRUD over any table in the registry. All values are bound as parameters. */
export class TableService {
  tableName(def: TableDef): string {
    return `${getLibrary()}.${q(def.table)}`;
  }

  /** SELECT expression for a column. Dates are returned as ISO strings regardless of job date format. */
  private selectExpr(col: ColumnDef): string {
    const name = q(col.name);
    if (col.type === 'date') return `CHAR(${name}, ISO) AS ${name}`;
    if (col.type === 'clob') return `CAST(${name} AS VARCHAR(32000)) AS ${name}`;
    return name;
  }

  private selectList(def: TableDef, listOnly: boolean): string {
    return def.columns
      .filter((c) => !listOnly || isListed(c))
      .map((c) => this.selectExpr(c))
      .join(', ');
  }

  private orderBy(def: TableDef, sort?: string, dir?: 'asc' | 'desc'): string {
    const sortCol = sort ? def.columns.find((c) => c.name === sort.toUpperCase() && c.type !== 'clob') : undefined;
    if (sortCol) {
      const tieBreak = pkColumns(def).filter((c) => c !== sortCol).map((c) => q(c.name));
      return [`${q(sortCol.name)} ${dir === 'desc' ? 'DESC' : 'ASC'}`, ...tieBreak].join(', ');
    }
    return def.orderBy
      .map((part) => {
        const [col, direction] = part.split(' ');
        return `${q(col)}${direction ? ' ' + direction : ''}`;
      })
      .join(', ');
  }

  mapRow(def: TableDef, row: Record<string, unknown>): DbRecord {
    const out: DbRecord = {};
    for (const col of def.columns) {
      if (!(col.name in row)) continue;
      const v = row[col.name];
      if (v === null || v === undefined) {
        out[col.name] = col.type === 'boolean' ? false : null;
        continue;
      }
      switch (col.type) {
        case 'char':
          out[col.name] = String(v).trimEnd();
          break;
        case 'varchar':
        case 'clob':
          out[col.name] = String(v);
          break;
        case 'date':
          out[col.name] = String(v).trim();
          break;
        case 'boolean':
          out[col.name] = Number(v) === 1;
          break;
        case 'percent':
          // REAL fractions come back as e.g. 0.15000000596 — tidy to 4 decimals
          out[col.name] = Math.round(Number(v) * 10000) / 10000;
          break;
        default:
          out[col.name] = Number(v);
      }
    }
    return out;
  }

  /** Parses primary-key values from a query string, coercing numeric keys. */
  parseKey(def: TableDef, source: Record<string, unknown>): KeyValues {
    const key: KeyValues = {};
    for (const col of pkColumns(def)) {
      const raw = source[col.name] ?? source[col.name.toLowerCase()];
      if (raw === undefined || raw === null || String(raw) === '') {
        throw httpError(400, `Missing key value: ${col.label}`);
      }
      if (isNumeric(col)) {
        const n = Number(raw);
        if (!Number.isFinite(n)) throw httpError(400, `${col.label} must be a number`);
        key[col.name] = n;
      } else {
        key[col.name] = String(raw);
      }
    }
    return key;
  }

  private whereKey(def: TableDef, key: KeyValues): { sql: string; params: SqlValue[] } {
    const pks = pkColumns(def);
    return {
      sql: pks.map((c) => `${q(c.name)} = ?`).join(' AND '),
      params: pks.map((c) => key[c.name]),
    };
  }

  async list(pool: PoolType, def: TableDef, opts: ListOptions): Promise<PaginatedResponse<DbRecord>> {
    const page = Math.max(1, Math.floor(opts.page) || 1);
    const limit = Math.min(500, Math.max(1, Math.floor(opts.limit) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: SqlValue[] = [];

    // Exact-match filters (e.g. ORDERDETAILS where ORDERID = 10248)
    for (const [name, value] of Object.entries(opts.filters ?? {})) {
      const col = def.columns.find((c) => c.name === name.toUpperCase());
      if (!col || col.type === 'clob' || value === undefined || value === '') continue;
      where.push(`${q(col.name)} = ?`);
      params.push(isNumeric(col) ? Number(value) : String(value));
    }

    // Free-text search across searchable columns and numeric keys
    const search = opts.search?.trim();
    if (search) {
      const pattern = `%${search.toUpperCase()}%`;
      const ors: string[] = [];
      for (const col of def.columns) {
        if (isSearchable(col) && !isNumeric(col)) {
          ors.push(`UPPER(${q(col.name)}) LIKE ?`);
          params.push(pattern);
        } else if ((col.pk || isSearchable(col)) && isNumeric(col)) {
          ors.push(`VARCHAR(${q(col.name)}) LIKE ?`);
          params.push(`%${search}%`);
        } else if (col.pk) {
          ors.push(`UPPER(${q(col.name)}) LIKE ?`);
          params.push(pattern);
        }
      }
      if (ors.length) where.push(`(${ors.join(' OR ')})`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await run<{ TOTAL: number }>(
      pool,
      `SELECT COUNT(*) AS TOTAL FROM ${this.tableName(def)} ${whereSql}`,
      params
    );
    const total = Number(countRows[0]?.TOTAL ?? 0);

    const rows = await run(
      pool,
      `SELECT ${this.selectList(def, true)}
         FROM ${this.tableName(def)}
         ${whereSql}
        ORDER BY ${this.orderBy(def, opts.sort, opts.dir)}
        OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY`,
      params
    );

    return {
      data: rows.map((r) => this.mapRow(def, r)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findByKey(pool: PoolType, def: TableDef, key: KeyValues): Promise<DbRecord | null> {
    const w = this.whereKey(def, key);
    const rows = await run(
      pool,
      `SELECT ${this.selectList(def, false)} FROM ${this.tableName(def)} WHERE ${w.sql}`,
      w.params
    );
    return rows.length ? this.mapRow(def, rows[0]) : null;
  }

  async create(pool: PoolType, def: TableDef, data: Record<string, unknown>): Promise<DbRecord> {
    const cols = def.columns.filter((c) => !c.identity);
    const values: SqlValue[] = cols.map((c) => {
      let v = data[c.name] as SqlValue | undefined;
      if ((v === null || v === undefined || v === '') && c.autoUuid) v = randomUUID();
      return v ?? null;
    });

    const insertSql = `INSERT INTO ${this.tableName(def)} (${cols.map((c) => q(c.name)).join(', ')})
                       VALUES (${cols.map(() => '?').join(', ')})`;
    const pks = pkColumns(def);
    let key: KeyValues;

    if (def.columns.some((c) => c.identity)) {
      // Let Db2 generate the identity value and read it back in the same statement
      const rows = await run(
        pool,
        `SELECT ${pks.map((c) => q(c.name)).join(', ')} FROM FINAL TABLE (${insertSql})`,
        values
      );
      if (!rows.length) throw new Error(`Insert into ${def.table} returned no key`);
      key = Object.fromEntries(pks.map((c) => [c.name, rows[0][c.name] as SqlValue]));
    } else {
      await run(pool, insertSql, values);
      key = Object.fromEntries(pks.map((c) => [c.name, values[cols.indexOf(c)]]));
    }

    const created = await this.findByKey(pool, def, key);
    if (!created) throw new Error(`Failed to retrieve created ${def.singular}`);
    return created;
  }

  async update(pool: PoolType, def: TableDef, key: KeyValues, data: Record<string, unknown>): Promise<DbRecord | null> {
    const existing = await this.findByKey(pool, def, key);
    if (!existing) return null;

    const cols = def.columns.filter((c) => !c.pk && !c.identity && c.name in data);
    if (cols.length) {
      const w = this.whereKey(def, key);
      await run(
        pool,
        `UPDATE ${this.tableName(def)} SET ${cols.map((c) => `${q(c.name)} = ?`).join(', ')} WHERE ${w.sql}`,
        [...cols.map((c) => (data[c.name] as SqlValue) ?? null), ...w.params]
      );
    }
    return this.findByKey(pool, def, key);
  }

  async delete(pool: PoolType, def: TableDef, key: KeyValues): Promise<boolean> {
    const existing = await this.findByKey(pool, def, key);
    if (!existing) return false;
    const w = this.whereKey(def, key);
    await run(pool, `DELETE FROM ${this.tableName(def)} WHERE ${w.sql}`, w.params);
    return true;
  }

  /** Value/label pairs for drop-downs on tables that reference this one. */
  async lookup(pool: PoolType, def: TableDef): Promise<LookupItem[]> {
    if (!def.lookup) throw httpError(400, `${def.label} does not provide a lookup list`);
    const pk = pkColumns(def)[0];
    const rows = await run<{ VALUE: unknown; LABEL: unknown }>(
      pool,
      `SELECT ${q(pk.name)} AS "VALUE", ${def.lookup.labelExpr} AS "LABEL"
         FROM ${this.tableName(def)}
        ORDER BY ${def.lookup.orderBy}
        FETCH FIRST 5000 ROWS ONLY`
    );
    return rows.map((r) => ({
      value: isNumeric(pk) ? Number(r.VALUE) : String(r.VALUE).trimEnd(),
      label: String(r.LABEL ?? '').trim(),
    }));
  }

  /** Suggests MAX(key) + 1 for user-supplied integer keys (EMPLOYEES, REGION). */
  async nextKey(pool: PoolType, def: TableDef): Promise<number | null> {
    const pk = pkColumns(def);
    if (pk.length !== 1 || !pk[0].suggestNext) return null;
    const rows = await run<{ NEXTKEY: number }>(
      pool,
      `SELECT COALESCE(MAX(${q(pk[0].name)}), 0) + 1 AS NEXTKEY FROM ${this.tableName(def)}`
    );
    return Number(rows[0]?.NEXTKEY ?? 1);
  }

  /** Row counts for every table, in a single round trip (used by the main menu). */
  async counts(pool: PoolType): Promise<Record<string, number>> {
    const sql = TABLES.map(
      (t) => `SELECT CAST('${t.key}' AS VARCHAR(40)) AS K, COUNT(*) AS N FROM ${this.tableName(t)}`
    ).join(' UNION ALL ');
    const rows = await run<{ K: string; N: number }>(pool, sql);
    return Object.fromEntries(rows.map((r) => [String(r.K).trim(), Number(r.N)]));
  }
}

export const tableService = new TableService();
