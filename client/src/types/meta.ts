/** Mirrors server/src/models/tableDefinitions.ts — served by GET /api/v1/meta/tables */

export type ColumnType =
  | 'char'
  | 'varchar'
  | 'clob'
  | 'integer'
  | 'smallint'
  | 'decimal'
  | 'money'
  | 'real'
  | 'percent'
  | 'date'
  | 'boolean';

export interface ColumnMeta {
  name: string;
  label: string;
  type: ColumnType;
  length?: number;
  required?: boolean;
  pk?: boolean;
  identity?: boolean;
  suggestNext?: boolean;
  autoUuid?: boolean;
  min?: number;
  max?: number;
  defaultValue?: string | number;
  references?: string;
  listed: boolean;
  searchable: boolean;
  help?: string;
}

export interface TableMeta {
  key: string;
  table: string;
  label: string;
  singular: string;
  description: string;
  group: string;
  icon: string;
  hasLookup: boolean;
  columns: ColumnMeta[];
}

export type FieldValue = string | number | boolean | null;
export type DbRecord = Record<string, FieldValue>;

export interface LookupItem {
  value: string | number;
  label: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  error: string;
  details?: Array<{ path: (string | number)[]; message: string }>;
}
