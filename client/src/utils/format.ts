import { ColumnMeta, FieldValue, LookupItem } from '../types/meta';

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const number = new Intl.NumberFormat();

export function formatMoney(v: number | null | undefined): string {
  return v === null || v === undefined ? '-' : money.format(v);
}

export function formatPercent(fraction: number | null | undefined): string {
  if (fraction === null || fraction === undefined) return '-';
  return `${Math.round(fraction * 10000) / 100}%`;
}

/** ISO yyyy-mm-dd → locale date (no timezone shift). */
export function formatDate(v: string | null | undefined): string {
  if (!v) return '-';
  const [y, m, d] = v.split('-').map(Number);
  if (!y || !m || !d) return v;
  return new Date(y, m - 1, d).toLocaleDateString();
}

export function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Display a field value according to its column metadata and lookup labels. */
export function formatField(col: ColumnMeta, value: FieldValue, lookups?: Record<string, LookupItem[]>): string {
  if (value === null || value === undefined || value === '') {
    return col.type === 'boolean' ? 'No' : '-';
  }
  if (col.references && lookups?.[col.references]) {
    const item = lookups[col.references].find((l) => String(l.value) === String(value));
    if (item) return item.label;
  }
  switch (col.type) {
    case 'money':
      return formatMoney(Number(value));
    case 'percent':
      return formatPercent(Number(value));
    case 'date':
      return formatDate(String(value));
    case 'boolean':
      return value === true || value === 1 ? 'Yes' : 'No';
    case 'decimal':
    case 'real':
      return number.format(Number(value));
    default:
      return String(value);
  }
}
