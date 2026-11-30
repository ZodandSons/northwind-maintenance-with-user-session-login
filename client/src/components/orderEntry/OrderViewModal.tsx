import { useEffect, useState } from 'react';
import { Modal, Button, Table, Row, Col, Badge } from 'react-bootstrap';
import { OrderView } from '../../types/orderEntry';
import { getOrder } from '../../api/orderEntryApi';
import { getErrorMessage } from '../../api/http';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { Alert } from '../common/Alert';
import { formatDate, formatMoney, formatPercent } from '../../utils/format';

interface OrderViewModalProps {
  orderId: number | null;
  onClose: () => void;
  /** When provided, shows a "Copy lines to new order" button (used by Order Entry) */
  onCopyLines?: (order: OrderView) => void;
}

/** Read-only view of a complete order: header, ship-to, lines and totals. */
export function OrderViewModal({ orderId, onClose, onCopyLines }: OrderViewModalProps) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (orderId === null) return;
    let cancelled = false;
    setOrder(null);
    setError(null);
    getOrder(orderId)
      .then((o) => !cancelled && setOrder(o))
      .catch((e) => !cancelled && setError(getErrorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const h = order?.header;

  return (
    <Modal show={orderId !== null} onHide={onClose} size="xl" centered scrollable>
      <Modal.Header closeButton>
        <Modal.Title>
          Order {orderId}{' '}
          {h &&
            (h.SHIPPEDDATE ? (
              <Badge bg="success" className="fs-6 align-middle">
                Shipped {formatDate(h.SHIPPEDDATE)}
              </Badge>
            ) : (
              <Badge bg="warning" text="dark" className="fs-6 align-middle">
                Not shipped
              </Badge>
            ))}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger" message={error} dismissible={false} />}
        {!order && !error && <LoadingSpinner message="Loading order..." />}
        {order && h && (
          <>
            <Row className="mb-3 small">
              <Col md={4}>
                <div className="text-muted">Customer</div>
                <div className="fw-semibold">
                  {h.CUSTOMERNAME ?? '-'} {h.CUSTOMERID && <span className="text-muted">({h.CUSTOMERID})</span>}
                </div>
                <div className="text-muted mt-2">Salesperson</div>
                <div>{h.EMPLOYEENAME ?? '-'}</div>
              </Col>
              <Col md={4}>
                <div className="text-muted">Order / Required</div>
                <div>
                  {formatDate(h.ORDERDATE)} / {formatDate(h.REQUIREDDATE)}
                </div>
                <div className="text-muted mt-2">Ship Via</div>
                <div>{h.SHIPPERNAME ?? '-'}</div>
              </Col>
              <Col md={4}>
                <div className="text-muted">Ship To</div>
                <div>{h.SHIPNAME}</div>
                <div>{h.SHIPADDRESS}</div>
                <div>{[h.SHIPCITY, h.SHIPREGION, h.SHIPPOSTALCODE].filter(Boolean).join(' ')}</div>
                <div>{h.SHIPCOUNTRY}</div>
              </Col>
            </Row>

            <Table size="sm" bordered hover responsive className="align-middle">
              <thead className="table-light">
                <tr>
                  <th>Product</th>
                  <th>Qty / Unit</th>
                  <th className="text-end">Unit Price</th>
                  <th className="text-end">Quantity</th>
                  <th className="text-end">Discount</th>
                  <th className="text-end">Extended</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((l) => (
                  <tr key={l.PRODUCTID}>
                    <td>
                      {l.PRODUCTNAME} <span className="text-muted small">#{l.PRODUCTID}</span>
                      {l.DISCONTINUED && (
                        <Badge bg="secondary" className="ms-2">
                          discontinued
                        </Badge>
                      )}
                    </td>
                    <td className="small text-muted">{l.QUANTITYPERUNIT}</td>
                    <td className="text-end">{formatMoney(l.UNITPRICE)}</td>
                    <td className="text-end">{l.QUANTITY}</td>
                    <td className="text-end">{l.DISCOUNT ? formatPercent(l.DISCOUNT) : '-'}</td>
                    <td className="text-end">{formatMoney(l.EXTENDEDPRICE)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} className="text-end">Subtotal</td>
                  <td className="text-end">{formatMoney(order.totals.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={5} className="text-end">Freight</td>
                  <td className="text-end">{formatMoney(order.totals.freight)}</td>
                </tr>
                <tr className="fw-bold">
                  <td colSpan={5} className="text-end">Total</td>
                  <td className="text-end">{formatMoney(order.totals.total)}</td>
                </tr>
              </tfoot>
            </Table>
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        {onCopyLines && order && (
          <Button
            variant="outline-primary"
            onClick={() => {
              onCopyLines(order);
              onClose();
            }}
          >
            Copy Lines to New Order
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
