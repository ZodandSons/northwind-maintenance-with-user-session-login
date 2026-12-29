import { describe, expect, it } from 'vitest';
import { TABLES, getTableDef, isListed, isSearchable, pkColumns, q, type ColumnDef } from '../src/models/tableDefinitions.js';

const col = (c: Partial<ColumnDef>): ColumnDef => ({ name: 'X', label: 'X', type: 'varchar', ...c });

describe('table registry', () => {
  it('defines all 14 NORTHWIND tables with unique keys', () => {
    expect(TABLES).toHaveLength(14);
    expect(new Set(TABLES.map((t) => t.key)).size).toBe(14);
    expect(new Set(TABLES.map((t) => t.table)).size).toBe(14);
  });

  it.each(TABLES.map((t) => [t.key, t]))('%s has a primary key and unique column names', (_key, def) => {
    expect(pkColumns(def).length).toBeGreaterThan(0);
    const names = def.columns.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(TABLES.map((t) => [t.key, t]))('%s default ORDER BY uses its own columns', (_key, def) => {
    for (const part of def.orderBy) {
      const [name, dir] = part.split(' ');
      expect(def.columns.map((c) => c.name)).toContain(name);
      if (dir) expect(['ASC', 'DESC']).toContain(dir);
    }
  });

  it('every foreign key references a registered table that offers a lookup', () => {
    for (const def of TABLES) {
      for (const c of def.columns.filter((c) => c.references)) {
        const target = getTableDef(c.references!);
        expect(target, `${def.key}.${c.name} → ${c.references}`).toBeDefined();
        expect(target!.lookup, `${c.references} needs a lookup for ${def.key}.${c.name}`).toBeDefined();
      }
    }
  });

  it('character columns declare a length', () => {
    for (const def of TABLES) {
      for (const c of def.columns.filter((c) => ['char', 'varchar', 'clob'].includes(c.type))) {
        expect(c.length, `${def.key}.${c.name}`).toBeGreaterThan(0);
      }
    }
  });

  it('identity columns are primary keys and are never required from the user', () => {
    for (const def of TABLES) {
      for (const c of def.columns.filter((c) => c.identity)) {
        expect(c.pk).toBe(true);
        expect(c.required).toBeFalsy();
      }
    }
  });

  it('has the composite-key tables', () => {
    expect(pkColumns(getTableDef('orderdetails')!).map((c) => c.name)).toEqual(['ORDERID', 'PRODUCTID']);
    expect(pkColumns(getTableDef('employeeterritories')!).map((c) => c.name)).toEqual(['EMPLOYEEID', 'TERRITORYID']);
    expect(pkColumns(getTableDef('customercustomerdemo')!).map((c) => c.name)).toEqual(['CUSTOMERID', 'CUSTOMERTYPEID']);
  });
});

describe('getTableDef', () => {
  it('is case-insensitive', () => {
    expect(getTableDef('Customers')?.table).toBe('CUSTOMERS');
  });

  it('returns undefined for unknown tables', () => {
    expect(getTableDef('nope')).toBeUndefined();
  });
});

describe('isListed', () => {
  it('always lists primary keys', () => {
    expect(isListed(col({ pk: true, listed: false }))).toBe(true);
  });
  it('honours an explicit listed flag', () => {
    expect(isListed(col({ listed: false }))).toBe(false);
    expect(isListed(col({ type: 'clob', listed: true }))).toBe(true);
  });
  it('hides CLOB columns by default', () => {
    expect(isListed(col({ type: 'clob' }))).toBe(false);
    expect(isListed(col({ type: 'integer' }))).toBe(true);
  });
});

describe('isSearchable', () => {
  it('searches character columns by default', () => {
    expect(isSearchable(col({ type: 'char' }))).toBe(true);
    expect(isSearchable(col({ type: 'varchar' }))).toBe(true);
    expect(isSearchable(col({ type: 'clob' }))).toBe(false);
    expect(isSearchable(col({ type: 'integer' }))).toBe(false);
  });
  it('honours an explicit searchable flag', () => {
    expect(isSearchable(col({ type: 'integer', searchable: true }))).toBe(true);
    expect(isSearchable(col({ type: 'varchar', searchable: false }))).toBe(false);
  });
});

describe('q', () => {
  it('double-quotes identifiers', () => {
    expect(q('GLOBAL')).toBe('"GLOBAL"');
  });
  it('escapes embedded double quotes', () => {
    expect(q('A"B')).toBe('"A""B"');
  });
});
