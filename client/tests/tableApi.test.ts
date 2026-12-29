import { describe, expect, it } from 'vitest';
import { keyOf } from '../src/api/tableApi';
import type { TableMeta } from '../src/types/meta';

const orderDetails: TableMeta = {
  key: 'orderdetails', table: 'ORDERDETAILS', label: 'Order Details', singular: 'Order Line',
  description: '', group: 'Sales', icon: '', hasLookup: false,
  columns: [
    { name: 'ORDERID', label: 'Order', type: 'integer', pk: true, listed: true, searchable: true },
    { name: 'PRODUCTID', label: 'Product', type: 'integer', pk: true, listed: true, searchable: false },
    { name: 'QUANTITY', label: 'Quantity', type: 'smallint', listed: true, searchable: false },
  ],
};

describe('keyOf', () => {
  it('returns only the primary-key values, including composite keys', () => {
    expect(keyOf(orderDetails, { ORDERID: 10248, PRODUCTID: 11, QUANTITY: 12 })).toEqual({ ORDERID: 10248, PRODUCTID: 11 });
  });
});
