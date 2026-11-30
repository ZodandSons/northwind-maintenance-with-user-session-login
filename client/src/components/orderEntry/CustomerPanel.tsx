import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Card, Row, Col, Tabs, Tab, Table, Button, Badge } from 'react-bootstrap';
import { CustomerSummary, FavouriteProduct, OrderSummary } from '../../types/orderEntry';
import { PaginatedResponse } from '../../types/meta';
import { getCustomerFavourites, getCustomerOrders, getCustomerSummary } from '../../api/orderEntryApi';
import { getErrorMessage } from '../../api/http';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { Alert } from '../common/Alert';
import { Pagination } from '../common/Pagination';
import { formatDate, formatMoney } from '../../utils/format';

interface CustomerPanelProps {
  customerId: string;
  /** Opens an order in the order viewer */
  onViewOrder: (orderId: number) => void;
  /** When provided, favourites get an "Add" button (Order Entry) */
  onAddProduct?: (product: FavouriteProduct) => void;
  /** Buttons shown in the card header */
  actions?: ReactNode;
  /** Called once the customer record has loaded */
  onLoaded?: (summary: CustomerSummary) => void;
  /** Bump to reload the statistics and history (e.g. after placing an order) */
  refreshToken?: number;
  compact?: boolean;
}

/**
 * Customer details, sales statistics, previous orders and most-ordered
 * products. Shared by the Order Entry panel and the Customer Inquiry screen.
 */
export function CustomerPanel({ customerId, onViewOrder, onAddProduct, actions, onLoaded, refreshToken = 0, compact }: CustomerPanelProps) {
  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [orders, setOrders] = useState<PaginatedResponse<OrderSummary> | null>(null);
  const [favourites, setFavourites] = useState<FavouriteProduct[] | null>(null);
  const [ordersPage, setOrdersPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    setFavourites(null);
    setError(null);
    Promise.all([getCustomerSummary(customerId), getCustomerFavourites(customerId)])
      .then(([s, f]) => {
        if (cancelled) return;
        setSummary(s);
        setFavourites(f);
        onLoaded?.(s);
      })
      .catch((e) => !cancelled && setError(getErrorMessage(e)));
    return () => {
      cancelled = true;
    };
    // onLoaded intentionally excluded: callers pass inline callbacks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, refreshToken]);

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await getCustomerOrders(customerId, ordersPage, compact ? 8 : 10));
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, [customerId, ordersPage, compact]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders, refreshToken]);

  useEffect(() => setOrdersPage(1), [customerId]);

  if (error) return <Alert variant="danger" message={error} dismissible={false} />;
  if (!summary) return <LoadingSpinner message="Loading customer..." />;

  const c = summary.customer;
  const s = summary.stats;

  return (
    <Card className="shadow-sm">
      <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div>
          <h5 className="mb-0">
            {c.COMPANYNAME} <code className="fs-6">{c.CUSTOMERID}</code>
          </h5>
        </div>
        <div className="d-flex gap-2">{actions}</div>
      </Card.Header>
      <Card.Body>
        <Row className="small g-3 mb-3">
          <Col md={compact ? 6 : 4}>
            <div className="text-muted">Contact</div>
            <div className="fw-semibold">{c.CONTACTNAME ?? '-'}</div>
            <div className="text-muted">{c.CONTACTTITLE}</div>
            <div className="mt-1">📞 {c.PHONE ?? '-'}</div>
            {c.FAX && <div>📠 {c.FAX}</div>}
          </Col>
          <Col md={compact ? 6 : 4}>
            <div className="text-muted">Address</div>
            <div>{c.ADDRESS}</div>
            <div>{[c.CITY, c.REGION, c.POSTALCODE].filter(Boolean).join(' ')}</div>
            <div>{c.COUNTRY}</div>
          </Col>
          <Col md={compact ? 12 : 4}>
            <Row className="g-2 text-center">
              {[
                ['Orders', s.orderCount.toLocaleString()],
                ['Open', String(s.openOrders)],
                ['Total Sales', formatMoney(s.totalSales)],
                ['Last Order', formatDate(s.lastOrder)],
              ].map(([label, value]) => (
                <Col xs={6} key={label}>
                  <div className="border rounded py-1 bg-light">
                    <div className="text-muted" style={{ fontSize: '.75rem' }}>
                      {label}
                    </div>
                    <div className="fw-semibold">{value}</div>
                  </div>
                </Col>
              ))}
            </Row>
          </Col>
        </Row>

        <Tabs defaultActiveKey="orders" className="mb-2" mountOnEnter>
          <Tab eventKey="orders" title={`Previous Orders (${s.orderCount})`}>
            {!orders ? (
              <LoadingSpinner />
            ) : orders.data.length === 0 ? (
              <p className="text-muted small py-2 mb-0">This customer has no previous orders.</p>
            ) : (
              <>
                <Table size="sm" hover responsive className="align-middle small mb-2">
                  <thead className="table-light">
                    <tr>
                      <th>Order</th>
                      <th>Date</th>
                      {!compact && <th>Salesperson</th>}
                      <th>Status</th>
                      <th className="text-end">Lines</th>
                      <th className="text-end">Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {orders.data.map((o) => (
                      <tr key={o.ORDERID} role="button" onClick={() => onViewOrder(o.ORDERID)}>
                        <td>{o.ORDERID}</td>
                        <td>{formatDate(o.ORDERDATE)}</td>
                        {!compact && <td>{o.EMPLOYEENAME}</td>}
                        <td>
                          {o.SHIPPEDDATE ? (
                            <Badge bg="success">Shipped</Badge>
                          ) : (
                            <Badge bg="warning" text="dark">
                              Open
                            </Badge>
                          )}
                        </td>
                        <td className="text-end">{o.LINECOUNT}</td>
                        <td className="text-end">{formatMoney(o.TOTAL)}</td>
                        <td className="text-end">
                          <Button size="sm" variant="link" className="p-0">
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <Pagination currentPage={orders.page} totalPages={orders.totalPages} onPageChange={setOrdersPage} />
              </>
            )}
          </Tab>
          <Tab eventKey="favourites" title="Frequently Ordered">
            {!favourites ? (
              <LoadingSpinner />
            ) : favourites.length === 0 ? (
              <p className="text-muted small py-2 mb-0">No order history yet.</p>
            ) : (
              <Table size="sm" hover responsive className="align-middle small mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Product</th>
                    <th className="text-end">Times</th>
                    <th className="text-end">Total Qty</th>
                    <th>Last Ordered</th>
                    <th className="text-end">Price</th>
                    <th className="text-end">Stock</th>
                    {onAddProduct && <th />}
                  </tr>
                </thead>
                <tbody>
                  {favourites.map((f) => (
                    <tr key={f.PRODUCTID} className={f.DISCONTINUED ? 'text-muted' : undefined}>
                      <td>
                        {f.PRODUCTNAME}
                        {f.DISCONTINUED && (
                          <Badge bg="secondary" className="ms-1">
                            discontinued
                          </Badge>
                        )}
                      </td>
                      <td className="text-end">{f.TIMESORDERED}</td>
                      <td className="text-end">{f.TOTALQTY}</td>
                      <td>{formatDate(f.LASTORDERED)}</td>
                      <td className="text-end">{formatMoney(f.UNITPRICE)}</td>
                      <td className="text-end">{f.UNITSINSTOCK}</td>
                      {onAddProduct && (
                        <td className="text-end">
                          <Button size="sm" variant="outline-primary" disabled={f.DISCONTINUED} onClick={() => onAddProduct(f)}>
                            Add
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Tab>
        </Tabs>
      </Card.Body>
    </Card>
  );
}
