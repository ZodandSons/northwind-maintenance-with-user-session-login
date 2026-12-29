import { DraftLine } from '../../types/orderEntry';

/**
 * Rounds half up to cents. Binary floating point stores 1.005 as 1.00499999…,
 * so plain Math.round(n * 100) would give 1.00; trimming to 15 significant
 * digits first removes that noise and gives 1.01.
 */
export const toCents = (n: number) => Math.round(Number((n * 100).toPrecision(15))) / 100;

/** Extended amount for one line: price × quantity × (1 − discount%), rounded to cents. Blank or invalid inputs count as 0. */
export function lineAmount(l: Pick<DraftLine, 'UNITPRICE' | 'QUANTITY' | 'DISCOUNTPCT'>): number {
  const price = Number(l.UNITPRICE) || 0;
  const qty = Number(l.QUANTITY) || 0;
  const disc = (Number(l.DISCOUNTPCT) || 0) / 100;
  return toCents(price * qty * (1 - disc));
}

export interface OrderTotals {
  subtotal: number;
  freight: number;
  total: number;
  totalQty: number;
}

/** Order totals from the draft lines and the freight field as typed. */
export function orderTotals(lines: Pick<DraftLine, 'UNITPRICE' | 'QUANTITY' | 'DISCOUNTPCT'>[], freightText: string): OrderTotals {
  const subtotal = toCents(lines.reduce((s, l) => s + lineAmount(l), 0));
  const freight = Number(freightText) || 0;
  return {
    subtotal,
    freight,
    total: toCents(subtotal + freight),
    totalQty: lines.reduce((s, l) => s + (Number(l.QUANTITY) || 0), 0),
  };
}

/** Validation messages for one line, matching the server's order rules. */
export function lineErrors(l: Pick<DraftLine, 'UNITPRICE' | 'QUANTITY' | 'DISCOUNTPCT'>): string[] {
  const errs: string[] = [];
  const qty = Number(l.QUANTITY);
  if (!Number.isInteger(qty) || qty < 1 || qty > 32767) errs.push('Quantity must be a whole number from 1 to 32767');
  const price = Number(l.UNITPRICE);
  if (l.UNITPRICE.trim() === '' || !Number.isFinite(price) || price < 0) errs.push('Unit price must be 0 or more');
  const disc = Number(l.DISCOUNTPCT || 0);
  if (!Number.isFinite(disc) || disc < 0 || disc > 100) errs.push('Discount must be between 0 and 100%');
  return errs;
}
