import { createApi } from './http';
import { DbRecord, LookupItem, PaginatedResponse, TableMeta } from '../types/meta';

const meta = createApi('/api/v1/meta');
const tables = createApi('/api/v1/tables');

export async function getTableMeta(): Promise<TableMeta[]> {
  return (await meta.get<TableMeta[]>('/tables')).data;
}

export async function getCounts(): Promise<Record<string, number>> {
  return (await meta.get<Record<string, number>>('/counts')).data;
}

export interface ListParams {
  page?: number;
  limit?: number;
  q?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  filter?: Record<string, string | number>;
}

export async function listRecords(table: string, params: ListParams = {}): Promise<PaginatedResponse<DbRecord>> {
  return (await tables.get<PaginatedResponse<DbRecord>>(`/${table}`, { params })).data;
}

/** Key values for a record, taken from its primary-key columns. */
export function keyOf(def: TableMeta, record: DbRecord): Record<string, string | number> {
  const key: Record<string, string | number> = {};
  for (const col of def.columns) {
    if (col.pk) key[col.name] = record[col.name] as string | number;
  }
  return key;
}

export async function getRecord(table: string, key: Record<string, string | number>): Promise<DbRecord> {
  return (await tables.get<DbRecord>(`/${table}/record`, { params: key })).data;
}

export async function createRecord(table: string, data: DbRecord): Promise<DbRecord> {
  return (await tables.post<DbRecord>(`/${table}`, data)).data;
}

export async function updateRecord(table: string, key: Record<string, string | number>, data: DbRecord): Promise<DbRecord> {
  return (await tables.put<DbRecord>(`/${table}/record`, data, { params: key })).data;
}

export async function deleteRecord(table: string, key: Record<string, string | number>): Promise<void> {
  await tables.delete(`/${table}/record`, { params: key });
}

export async function getLookup(table: string): Promise<LookupItem[]> {
  return (await tables.get<LookupItem[]>(`/${table}/lookup`)).data;
}

export async function getNextKey(table: string): Promise<number | null> {
  return (await tables.get<{ next: number | null }>(`/${table}/next-key`)).data.next;
}
