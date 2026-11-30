/**
 * Table registry for the NORTHWIND schema.
 *
 * Every maintenance screen in the application is driven by the definitions in
 * this file: the generic service builds its SQL from them, the Zod validation
 * schemas are generated from them, and the client renders its list, detail and
 * form views from the same metadata (served by GET /api/v1/meta/tables).
 *
 * To add a column or a table, change it here — no other server code needs to
 * change.
 */

export type ColumnType =
  | 'char'      // fixed-length CHAR(n) — values are blank-padded by Db2, trimmed on read
  | 'varchar'   // VARCHAR(n)
  | 'clob'      // CLOB — rendered as a textarea, excluded from list queries
  | 'integer'
  | 'smallint'
  | 'decimal'   // DECIMAL(p,s)
  | 'money'     // DECIMAL(19,4) used for currency
  | 'real'      // REAL (floating point)
  | 'percent'   // REAL fraction 0..1 shown to the user as a percentage
  | 'date'
  | 'boolean';  // SMALLINT 0/1

export interface ColumnDef {
  /** SQL column name (upper case, as in the schema) */
  name: string;
  /** Label shown in the UI */
  label: string;
  type: ColumnType;
  /** Maximum length for character columns */
  length?: number;
  /** Column is NOT NULL and must be supplied by the user */
  required?: boolean;
  /** Part of the primary key */
  pk?: boolean;
  /** GENERATED ALWAYS AS IDENTITY — never supplied on insert */
  identity?: boolean;
  /** Primary key is supplied by the user but the UI can suggest MAX + 1 */
  suggestNext?: boolean;
  /** Generate a UUID on insert when no value is supplied */
  autoUuid?: boolean;
  /** Numeric bounds (check constraints) */
  min?: number;
  max?: number;
  /** Value used when the user leaves a NOT NULL column with a default empty */
  defaultValue?: string | number;
  /** Foreign key: key of the referenced table in this registry */
  references?: string;
  /** Show the column in the list view (default true, except CLOB columns) */
  listed?: boolean;
  /** Include the column in the free-text search (default: char/varchar columns) */
  searchable?: boolean;
  /** Free-text hint shown under the field */
  help?: string;
}

export interface LookupDef {
  /** SQL expression used as the label in drop-downs (may reference any column) */
  labelExpr: string;
  /** ORDER BY clause for the lookup list */
  orderBy: string;
}

export type MenuGroup = 'Sales' | 'Products' | 'Employees & Territories' | 'Administration';

export interface TableDef {
  /** URL-safe key, used in /api/v1/tables/:key */
  key: string;
  /** SQL table name inside the library */
  table: string;
  label: string;
  singular: string;
  description: string;
  group: MenuGroup;
  icon: string;
  columns: ColumnDef[];
  /** Default ORDER BY columns */
  orderBy: string[];
  /** Drop-down definition when other tables reference this one */
  lookup?: LookupDef;
}

export const TABLES: TableDef[] = [
  // ───────────────────────────── Sales ─────────────────────────────
  {
    key: 'customers',
    table: 'CUSTOMERS',
    label: 'Customers',
    singular: 'Customer',
    description: 'Customer companies that place orders.',
    group: 'Sales',
    icon: '🏢',
    orderBy: ['CUSTOMERID'],
    lookup: { labelExpr: `TRIM(CUSTOMERID) || ' - ' || COMPANYNAME`, orderBy: 'COMPANYNAME' },
    columns: [
      { name: 'CUSTOMERID', label: 'Customer ID', type: 'char', length: 5, required: true, pk: true, help: '5-character mnemonic code, e.g. ALFKI' },
      { name: 'COMPANYNAME', label: 'Company Name', type: 'varchar', length: 40, required: true },
      { name: 'CONTACTNAME', label: 'Contact Name', type: 'varchar', length: 30 },
      { name: 'CONTACTTITLE', label: 'Contact Title', type: 'varchar', length: 30, listed: false },
      { name: 'ADDRESS', label: 'Address', type: 'varchar', length: 60, listed: false },
      { name: 'CITY', label: 'City', type: 'varchar', length: 15 },
      { name: 'REGION', label: 'Region / State', type: 'varchar', length: 15, listed: false },
      { name: 'POSTALCODE', label: 'Postal Code', type: 'varchar', length: 10, listed: false },
      { name: 'COUNTRY', label: 'Country', type: 'varchar', length: 15 },
      { name: 'PHONE', label: 'Phone', type: 'varchar', length: 24 },
      { name: 'FAX', label: 'Fax', type: 'varchar', length: 24, listed: false },
    ],
  },
  {
    key: 'orders',
    table: 'ORDERS',
    label: 'Orders',
    singular: 'Order',
    description: 'Order headers: customer, salesperson, dates, shipping and freight.',
    group: 'Sales',
    icon: '🧾',
    orderBy: ['ORDERID DESC'],
    lookup: { labelExpr: `VARCHAR(ORDERID) || ' - ' || COALESCE(TRIM(CUSTOMERID), '') || ' - ' || COALESCE(CHAR(ORDERDATE, ISO), '')`, orderBy: 'ORDERID DESC' },
    columns: [
      { name: 'ORDERID', label: 'Order ID', type: 'integer', pk: true, identity: true },
      { name: 'CUSTOMERID', label: 'Customer', type: 'char', length: 5, references: 'customers' },
      { name: 'EMPLOYEEID', label: 'Salesperson', type: 'integer', references: 'employees' },
      { name: 'ORDERDATE', label: 'Order Date', type: 'date' },
      { name: 'REQUIREDDATE', label: 'Required Date', type: 'date', listed: false },
      { name: 'SHIPPEDDATE', label: 'Shipped Date', type: 'date', help: 'Leave blank until the order ships' },
      { name: 'SHIPVIA', label: 'Ship Via', type: 'integer', references: 'shippers' },
      { name: 'FREIGHT', label: 'Freight', type: 'money', min: 0, defaultValue: 0 },
      { name: 'SHIPNAME', label: 'Ship Name', type: 'varchar', length: 40, listed: false },
      { name: 'SHIPADDRESS', label: 'Ship Address', type: 'varchar', length: 60, listed: false },
      { name: 'SHIPCITY', label: 'Ship City', type: 'varchar', length: 15, listed: false },
      { name: 'SHIPREGION', label: 'Ship Region', type: 'varchar', length: 15, listed: false },
      { name: 'SHIPPOSTALCODE', label: 'Ship Postal Code', type: 'varchar', length: 10, listed: false },
      { name: 'SHIPCOUNTRY', label: 'Ship Country', type: 'varchar', length: 15 },
    ],
  },
  {
    key: 'orderdetails',
    table: 'ORDERDETAILS',
    label: 'Order Details',
    singular: 'Order Line',
    description: 'Order line items: product, price at time of sale, quantity and discount.',
    group: 'Sales',
    icon: '📋',
    orderBy: ['ORDERID DESC', 'PRODUCTID'],
    columns: [
      { name: 'ORDERID', label: 'Order', type: 'integer', required: true, pk: true, references: 'orders', searchable: true },
      { name: 'PRODUCTID', label: 'Product', type: 'integer', required: true, pk: true, references: 'products' },
      { name: 'UNITPRICE', label: 'Unit Price', type: 'money', required: true, min: 0, defaultValue: 0 },
      { name: 'QUANTITY', label: 'Quantity', type: 'smallint', required: true, min: 1, defaultValue: 1 },
      { name: 'DISCOUNT', label: 'Discount', type: 'percent', required: true, min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    key: 'shippers',
    table: 'SHIPPERS',
    label: 'Shippers',
    singular: 'Shipper',
    description: 'Freight carriers used to ship orders.',
    group: 'Sales',
    icon: '🚚',
    orderBy: ['SHIPPERID'],
    lookup: { labelExpr: 'COMPANYNAME', orderBy: 'COMPANYNAME' },
    columns: [
      { name: 'SHIPPERID', label: 'Shipper ID', type: 'integer', pk: true, identity: true },
      { name: 'COMPANYNAME', label: 'Company Name', type: 'varchar', length: 40, required: true },
      { name: 'PHONE', label: 'Phone', type: 'varchar', length: 24 },
    ],
  },
  {
    key: 'customerdemographics',
    table: 'CUSTOMERDEMOGRAPHICS',
    label: 'Customer Demographics',
    singular: 'Customer Type',
    description: 'Customer type codes and their descriptions.',
    group: 'Sales',
    icon: '🏷️',
    orderBy: ['CUSTOMERTYPEID'],
    lookup: { labelExpr: 'TRIM(CUSTOMERTYPEID)', orderBy: 'CUSTOMERTYPEID' },
    columns: [
      { name: 'CUSTOMERTYPEID', label: 'Customer Type ID', type: 'char', length: 10, required: true, pk: true },
      { name: 'CUSTOMERDESC', label: 'Description', type: 'clob', length: 32000 },
    ],
  },
  {
    key: 'customercustomerdemo',
    table: 'CUSTOMERCUSTOMERDEMO',
    label: 'Customer Type Assignments',
    singular: 'Customer Type Assignment',
    description: 'Links customers to demographic types (many-to-many).',
    group: 'Sales',
    icon: '🔗',
    orderBy: ['CUSTOMERID', 'CUSTOMERTYPEID'],
    columns: [
      { name: 'CUSTOMERID', label: 'Customer', type: 'char', length: 5, required: true, pk: true, references: 'customers' },
      { name: 'CUSTOMERTYPEID', label: 'Customer Type', type: 'char', length: 10, required: true, pk: true, references: 'customerdemographics' },
    ],
  },

  // ──────────────────────────── Products ────────────────────────────
  {
    key: 'products',
    table: 'PRODUCTS',
    label: 'Products',
    singular: 'Product',
    description: 'Product catalog, list prices and stock levels.',
    group: 'Products',
    icon: '📦',
    orderBy: ['PRODUCTID'],
    lookup: { labelExpr: `PRODUCTNAME || CASE WHEN DISCONTINUED = 1 THEN ' (discontinued)' ELSE '' END`, orderBy: 'PRODUCTNAME' },
    columns: [
      { name: 'PRODUCTID', label: 'Product ID', type: 'integer', pk: true, identity: true },
      { name: 'PRODUCTNAME', label: 'Product Name', type: 'varchar', length: 40, required: true },
      { name: 'SUPPLIERID', label: 'Supplier', type: 'integer', references: 'suppliers' },
      { name: 'CATEGORYID', label: 'Category', type: 'integer', references: 'categories' },
      { name: 'QUANTITYPERUNIT', label: 'Quantity per Unit', type: 'varchar', length: 20, listed: false, help: 'e.g. 10 boxes x 20 bags' },
      { name: 'UNITPRICE', label: 'Unit Price', type: 'money', min: 0, defaultValue: 0 },
      { name: 'UNITSINSTOCK', label: 'In Stock', type: 'smallint', min: 0, defaultValue: 0 },
      { name: 'UNITSONORDER', label: 'On Order', type: 'smallint', min: 0, defaultValue: 0 },
      { name: 'REORDERLEVEL', label: 'Reorder Level', type: 'smallint', min: 0, defaultValue: 0, listed: false },
      { name: 'DISCONTINUED', label: 'Discontinued', type: 'boolean', required: true, defaultValue: 0 },
    ],
  },
  {
    key: 'categories',
    table: 'CATEGORIES',
    label: 'Categories',
    singular: 'Category',
    description: 'Product categories.',
    group: 'Products',
    icon: '🗂️',
    orderBy: ['CATEGORYID'],
    lookup: { labelExpr: 'CATEGORYNAME', orderBy: 'CATEGORYNAME' },
    columns: [
      { name: 'CATEGORYID', label: 'Category ID', type: 'integer', pk: true, identity: true },
      { name: 'CATEGORYNAME', label: 'Category Name', type: 'varchar', length: 15, required: true },
      { name: 'DESCRIPTION', label: 'Description', type: 'clob', length: 32000 },
    ],
  },
  {
    key: 'suppliers',
    table: 'SUPPLIERS',
    label: 'Suppliers',
    singular: 'Supplier',
    description: 'Product vendors and their contacts.',
    group: 'Products',
    icon: '🏭',
    orderBy: ['SUPPLIERID'],
    lookup: { labelExpr: 'COMPANYNAME', orderBy: 'COMPANYNAME' },
    columns: [
      { name: 'SUPPLIERID', label: 'Supplier ID', type: 'integer', pk: true, identity: true },
      { name: 'COMPANYNAME', label: 'Company Name', type: 'varchar', length: 40, required: true },
      { name: 'CONTACTNAME', label: 'Contact Name', type: 'varchar', length: 30 },
      { name: 'CONTACTTITLE', label: 'Contact Title', type: 'varchar', length: 30, listed: false },
      { name: 'ADDRESS', label: 'Address', type: 'varchar', length: 60, listed: false },
      { name: 'CITY', label: 'City', type: 'varchar', length: 15 },
      { name: 'REGION', label: 'Region / State', type: 'varchar', length: 15, listed: false },
      { name: 'POSTALCODE', label: 'Postal Code', type: 'varchar', length: 10, listed: false },
      { name: 'COUNTRY', label: 'Country', type: 'varchar', length: 15 },
      { name: 'PHONE', label: 'Phone', type: 'varchar', length: 24 },
      { name: 'FAX', label: 'Fax', type: 'varchar', length: 24, listed: false },
      { name: 'HOMEPAGE', label: 'Home Page', type: 'clob', length: 32000 },
    ],
  },

  // ───────────────────── Employees & Territories ─────────────────────
  {
    key: 'employees',
    table: 'EMPLOYEES',
    label: 'Employees',
    singular: 'Employee',
    description: 'Sales staff and their reporting hierarchy.',
    group: 'Employees & Territories',
    icon: '👤',
    orderBy: ['EMPLOYEEID'],
    lookup: { labelExpr: `FIRSTNAME || ' ' || LASTNAME`, orderBy: 'LASTNAME, FIRSTNAME' },
    columns: [
      { name: 'EMPLOYEEID', label: 'Employee ID', type: 'integer', required: true, pk: true, suggestNext: true },
      { name: 'LASTNAME', label: 'Last Name', type: 'varchar', length: 20, required: true },
      { name: 'FIRSTNAME', label: 'First Name', type: 'varchar', length: 10, required: true },
      { name: 'TITLE', label: 'Title', type: 'varchar', length: 30 },
      { name: 'TITLEOFCOURTESY', label: 'Title of Courtesy', type: 'varchar', length: 25, listed: false, help: 'e.g. Ms., Dr.' },
      { name: 'BIRTHDATE', label: 'Birth Date', type: 'date', listed: false },
      { name: 'HIREDATE', label: 'Hire Date', type: 'date' },
      { name: 'ADDRESS', label: 'Address', type: 'varchar', length: 60, listed: false },
      { name: 'CITY', label: 'City', type: 'varchar', length: 15 },
      { name: 'REGION', label: 'Region / State', type: 'varchar', length: 15, listed: false },
      { name: 'POSTALCODE', label: 'Postal Code', type: 'varchar', length: 10, listed: false },
      { name: 'COUNTRY', label: 'Country', type: 'varchar', length: 15, listed: false },
      { name: 'HOMEPHONE', label: 'Home Phone', type: 'varchar', length: 24, listed: false },
      { name: 'EXTENSION', label: 'Extension', type: 'varchar', length: 4 },
      { name: 'NOTES', label: 'Notes', type: 'clob', length: 32000 },
      { name: 'REPORTSTO', label: 'Reports To', type: 'integer', references: 'employees' },
    ],
  },
  {
    key: 'employeeterritories',
    table: 'EMPLOYEETERRITORIES',
    label: 'Employee Territories',
    singular: 'Employee Territory',
    description: 'Assigns employees to sales territories (many-to-many).',
    group: 'Employees & Territories',
    icon: '🧭',
    orderBy: ['EMPLOYEEID', 'TERRITORYID'],
    columns: [
      { name: 'EMPLOYEEID', label: 'Employee', type: 'integer', required: true, pk: true, references: 'employees' },
      { name: 'TERRITORYID', label: 'Territory', type: 'varchar', length: 20, required: true, pk: true, references: 'territories' },
    ],
  },
  {
    key: 'territories',
    table: 'TERRITORIES',
    label: 'Territories',
    singular: 'Territory',
    description: 'Sales territories within regions.',
    group: 'Employees & Territories',
    icon: '🗺️',
    orderBy: ['TERRITORYID'],
    lookup: { labelExpr: `TRIM(TERRITORYID) || ' - ' || TRIM(TERRITORYDESCRIPTION)`, orderBy: 'TERRITORYDESCRIPTION' },
    columns: [
      { name: 'TERRITORYID', label: 'Territory ID', type: 'varchar', length: 20, required: true, pk: true },
      { name: 'TERRITORYDESCRIPTION', label: 'Description', type: 'char', length: 50, required: true },
      { name: 'REGIONID', label: 'Region', type: 'integer', required: true, references: 'region' },
    ],
  },
  {
    key: 'region',
    table: 'REGION',
    label: 'Regions',
    singular: 'Region',
    description: 'Sales regions.',
    group: 'Employees & Territories',
    icon: '🌐',
    orderBy: ['REGIONID'],
    lookup: { labelExpr: 'TRIM(REGIONDESCRIPTION)', orderBy: 'REGIONDESCRIPTION' },
    columns: [
      { name: 'REGIONID', label: 'Region ID', type: 'integer', required: true, pk: true, suggestNext: true },
      { name: 'REGIONDESCRIPTION', label: 'Description', type: 'char', length: 50, required: true },
    ],
  },

  // ───────────────────────── Administration ─────────────────────────
  {
    key: 'agentguidance',
    table: 'AGENTGUIDANCE',
    label: 'Agent Guidance',
    singular: 'Guidance Entry',
    description: 'Short guidance strings for applications or agents.',
    group: 'Administration',
    icon: '💡',
    orderBy: ['ID'],
    columns: [
      { name: 'ID', label: 'ID', type: 'varchar', length: 36, required: true, pk: true, autoUuid: true, help: 'Leave blank to generate a UUID' },
      { name: 'GUIDANCE', label: 'Guidance', type: 'varchar', length: 100, required: true },
      { name: 'GLOBAL', label: 'Global', type: 'boolean', required: true, defaultValue: 0 },
    ],
  },
];

const TABLES_BY_KEY = new Map(TABLES.map((t) => [t.key, t]));

export function getTableDef(key: string): TableDef | undefined {
  return TABLES_BY_KEY.get(key.toLowerCase());
}

export function pkColumns(def: TableDef): ColumnDef[] {
  return def.columns.filter((c) => c.pk);
}

export function isListed(col: ColumnDef): boolean {
  if (col.pk) return true;
  if (col.listed !== undefined) return col.listed;
  return col.type !== 'clob';
}

export function isSearchable(col: ColumnDef): boolean {
  if (col.searchable !== undefined) return col.searchable;
  return col.type === 'char' || col.type === 'varchar';
}

/** Always double-quote identifiers: keeps reserved words such as GLOBAL safe. */
export function q(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}
