import { useEffect, useState } from 'react';
import { Card, Row, Col, Table } from 'react-bootstrap';
import { ProductSearch, StockBadge } from '../orderEntry/ProductSearch';
import { OrderViewModal } from '../orderEntry/OrderViewModal';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { ProductHistory, ProductInfo } from '../../types/orderEntry';
import { getProductHistory } from '../../api/orderEntryApi';
import { getErrorMessage } from '../../api/http';
import { formatDate, formatMoney, formatPercent } from '../../utils/format';

/** Product look-up: catalogue search with stock levels and sales history for the selected product. */
export function ProductInquiry() {
  const [selected, setSelected] = useState<ProductInfo | null>(null);
  const [history, setHistory] = useState<ProductHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewOrderId, setViewOrderId] = useState<number | null>(null);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setHistory(null);
    setError(null);
    getProductHistory(selected.PRODUCTID)
      .then((h) => !cancelled && setHistory(h))
      .catch((e) => !cancelled && setError(getErrorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  return (
    <Row className="g-3">
      <Col xl={selected ? 7 : 12}>
        <Card>
          <Card.Header>
            <h5 className="mb-0">📦 Product Inquiry</h5>
          </Card.Header>
          <Card.Body>
            <ProductSearch onSelect={setSelected} selectedId={selected?.PRODUCTID} autoFocus pageSize={15} />
          </Card.Body>
        </Card>
      </Col>

      {selected && (
        <Col xl={5}>
          <Card className="shadow-sm">
            <Card.Header className="d-flex justify-content-between align-items-start">
              <div>
                <h5 className="mb-0">{selected.PRODUCTNAME}</h5>
                <small className="text-muted">
                  #{selected.PRODUCTID} · {selected.CATEGORYNAME} · {selected.SUPPLIERNAME}
                </small>
              </div>
              <button type="button" className="btn-close" aria-label="Close" onClick={() => setSelected(null)} />
            </Card.Header>
            <Card.Body>
              <Row className="g-2 text-center small mb-3">
                {[
                  ['List Price', formatMoney(selected.UNITPRICE)],
                  ['Qty / Unit', selected.QUANTITYPERUNIT ?? '-'],
                  ['In Stock', String(selected.UNITSINSTOCK)],
                  ['On Order', String(selected.UNITSONORDER)],
                  ['Reorder Level', String(selected.REORDERLEVEL)],
                ].map(([label, value]) => (
                  <Col xs={4} key={label}>
                    <div className="border rounded py-1 bg-light h-100">
                      <div className="text-muted" style={{ fontSize: '.75rem' }}>
                        {label}
                      </div>
                      <div className="fw-semibold">{value}</div>
                    </div>
                  </Col>
                ))}
                <Col xs={4} className="d-flex align-items-center justify-content-center">
                  <StockBadge product={selected} />
                </Col>
              </Row>

              <h6 className="small text-uppercase text-muted fw-bold">Sales History</h6>
              {error && <div className="text-danger small">{error}</div>}
              {!history && !error ? (
                <LoadingSpinner />
              ) : history ? (
                <>
                  <p className="small mb-2">
                    Ordered on <strong>{history.stats.orderCount}</strong> orders, <strong>{history.stats.totalQty}</strong> units,
                    total sales <strong>{formatMoney(history.stats.totalSales)}</strong>. Last ordered{' '}
                    {formatDate(history.stats.lastOrdered)}.
                  </p>
                  {history.recent.length > 0 && (
                    <Table size="sm" hover responsive className="small align-middle">
                      <thead className="table-light">
                        <tr>
                          <th>Order</th>
                          <th>Date</th>
                          <th>Customer</th>
                          <th className="text-end">Qty</th>
                          <th className="text-end">Price</th>
                          <th className="text-end">Disc</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.recent.map((r) => (
                          <tr key={r.ORDERID} role="button" onClick={() => setViewOrderId(r.ORDERID)}>
                            <td>{r.ORDERID}</td>
                            <td>{formatDate(r.ORDERDATE)}</td>
                            <td>{r.CUSTOMERNAME}</td>
                            <td className="text-end">{r.QUANTITY}</td>
                            <td className="text-end">{formatMoney(r.UNITPRICE)}</td>
                            <td className="text-end">{r.DISCOUNT ? formatPercent(r.DISCOUNT) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </>
              ) : null}
            </Card.Body>
          </Card>
        </Col>
      )}

      <OrderViewModal orderId={viewOrderId} onClose={() => setViewOrderId(null)} />
    </Row>
  );
}
