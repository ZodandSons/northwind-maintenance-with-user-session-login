import { DbRecord } from './meta';

export interface CustomerStats {
  orderCount: number;
  openOrders: number;
  firstOrder: string | null;
  lastOrder: string | null;
  totalSales: number;
}

export interface CustomerSummary {
  customer: DbRecord;
  stats: CustomerStats;
}

export interface OrderSummary {
  ORDERID: number;
  ORDERDATE: string | null;
  REQUIREDDATE: string | null;
  SHIPPEDDATE: string | null;
  SHIPPERNAME: string | null;
  EMPLOYEENAME: string | null;
  LINECOUNT: number;
  SUBTOTAL: number;
  FREIGHT: number;
  TOTAL: number;
}

export interface OrderHeader {
  ORDERID: number;
  CUSTOMERID: string | null;
  CUSTOMERNAME: string | null;
  EMPLOYEEID: number | null;
  EMPLOYEENAME: string | null;
  ORDERDATE: string | null;
  REQUIREDDATE: string | null;
  SHIPPEDDATE: string | null;
  SHIPVIA: number | null;
  SHIPPERNAME: string | null;
  FREIGHT: number;
  SHIPNAME: string | null;
  SHIPADDRESS: string | null;
  SHIPCITY: string | null;
  SHIPREGION: string | null;
  SHIPPOSTALCODE: string | null;
  SHIPCOUNTRY: string | null;
}

export interface OrderLineView {
  PRODUCTID: number;
  PRODUCTNAME: string | null;
  QUANTITYPERUNIT: string | null;
  LISTPRICE: number;
  UNITSINSTOCK: number;
  DISCONTINUED: boolean;
  UNITPRICE: number;
  QUANTITY: number;
  DISCOUNT: number;
  EXTENDEDPRICE: number;
}

export interface OrderView {
  header: OrderHeader;
  lines: OrderLineView[];
  totals: { subtotal: number; freight: number; total: number };
}

export interface ProductInfo {
  PRODUCTID: number;
  PRODUCTNAME: string;
  QUANTITYPERUNIT: string | null;
  UNITPRICE: number;
  UNITSINSTOCK: number;
  UNITSONORDER: number;
  REORDERLEVEL: number;
  DISCONTINUED: boolean;
  CATEGORYID: number | null;
  CATEGORYNAME: string | null;
  SUPPLIERID: number | null;
  SUPPLIERNAME: string | null;
}

export interface FavouriteProduct {
  PRODUCTID: number;
  PRODUCTNAME: string;
  QUANTITYPERUNIT: string | null;
  UNITPRICE: number;
  UNITSINSTOCK: number;
  DISCONTINUED: boolean;
  TIMESORDERED: number;
  TOTALQTY: number;
  LASTORDERED: string | null;
}

export interface ProductHistory {
  stats: { orderCount: number; totalQty: number; totalSales: number; lastOrdered: string | null };
  recent: Array<{
    ORDERID: number;
    ORDERDATE: string | null;
    CUSTOMERID: string | null;
    CUSTOMERNAME: string | null;
    QUANTITY: number;
    UNITPRICE: number;
    DISCOUNT: number;
    EXTENDEDPRICE: number;
  }>;
}

/** A line being edited on the order entry panel */
export interface DraftLine {
  PRODUCTID: number;
  PRODUCTNAME: string;
  QUANTITYPERUNIT: string | null;
  LISTPRICE: number;
  UNITSINSTOCK: number;
  UNITPRICE: string;
  QUANTITY: string;
  /** Percentage as typed by the user, e.g. "5" for 5% */
  DISCOUNTPCT: string;
}

export interface NewOrderRequest {
  CUSTOMERID: string;
  EMPLOYEEID: number | null;
  ORDERDATE: string;
  REQUIREDDATE: string | null;
  SHIPVIA: number | null;
  FREIGHT: number;
  SHIPNAME: string;
  SHIPADDRESS: string;
  SHIPCITY: string;
  SHIPREGION: string;
  SHIPPOSTALCODE: string;
  SHIPCOUNTRY: string;
  lines: Array<{ PRODUCTID: number; UNITPRICE: number; QUANTITY: number; DISCOUNT: number }>;
}
