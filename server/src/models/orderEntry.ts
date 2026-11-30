import { z } from 'zod';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .max(max, `${label} must be ${max} characters or less`)
    .transform((v) => (v.trim() === '' ? null : v.trim()))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalDate = (label: string) =>
  z
    .union([z.string().regex(DATE_RE, `${label} must be a date (YYYY-MM-DD)`), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null));

export const OrderLineSchema = z.object({
  PRODUCTID: z.number({ required_error: 'Product is required' }).int().positive(),
  UNITPRICE: z.number({ required_error: 'Unit price is required' }).min(0, 'Unit price cannot be negative'),
  QUANTITY: z
    .number({ required_error: 'Quantity is required' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(32767, 'Quantity must be 32767 or less'),
  DISCOUNT: z.number().min(0, 'Discount cannot be negative').max(1, 'Discount cannot exceed 100%').default(0),
});

export const OrderEntrySchema = z
  .object({
    CUSTOMERID: z.string({ required_error: 'Customer is required' }).trim().min(1, 'Customer is required').max(5),
    EMPLOYEEID: z.number({ required_error: 'Salesperson is required', invalid_type_error: 'Salesperson is required' }).int(),
    ORDERDATE: z.string({ required_error: 'Order date is required' }).regex(DATE_RE, 'Order date must be a date (YYYY-MM-DD)'),
    REQUIREDDATE: optionalDate('Required date'),
    SHIPVIA: z.number({ required_error: 'Ship via is required', invalid_type_error: 'Ship via is required' }).int(),
    FREIGHT: z.number().min(0, 'Freight cannot be negative').default(0),
    SHIPNAME: optionalText(40, 'Ship name'),
    SHIPADDRESS: optionalText(60, 'Ship address'),
    SHIPCITY: optionalText(15, 'Ship city'),
    SHIPREGION: optionalText(15, 'Ship region'),
    SHIPPOSTALCODE: optionalText(10, 'Ship postal code'),
    SHIPCOUNTRY: optionalText(15, 'Ship country'),
    lines: z.array(OrderLineSchema, { required_error: 'An order needs at least one line' }).min(1, 'An order needs at least one line').max(200, 'An order can have at most 200 lines'),
  })
  .refine((o) => !o.REQUIREDDATE || o.REQUIREDDATE >= o.ORDERDATE, {
    message: 'Required date cannot be before the order date',
    path: ['REQUIREDDATE'],
  })
  .refine((o) => new Set(o.lines.map((l) => l.PRODUCTID)).size === o.lines.length, {
    message: 'Each product can appear only once on an order — combine the quantities instead',
    path: ['lines'],
  });

export type OrderEntry = z.infer<typeof OrderEntrySchema>;
export type OrderLine = z.infer<typeof OrderLineSchema>;
