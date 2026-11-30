import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, Row, Col, Form, Button, Table, InputGroup, Badge, Collapse } from 'react-bootstrap';
import { CustomerSearch } from './CustomerSearch';
import { CustomerPanel } from './CustomerPanel';
import { ProductLookupModal } from './ProductLookupModal';
import { OrderViewModal } from './OrderViewModal';
import { ConfirmModal } from '../common/ConfirmModal';
import { Alert } from '../common/Alert';
import { CustomerSummary, DraftLine, NewOrderRequest, OrderView } from '../../types/orderEntry';
import { LookupItem } from '../../types/meta';
import { createOrder } from '../../api/orderEntryApi';
import { getLookup } from '../../api/tableApi';
import { getErrorMessage } from '../../api/http';
import { formatMoney, todayIso } from '../../utils/format';
import type { Screen } from '../../App';

interface OrderEntryProps {
  initialCustomerId?: string;
  onNavigate: (screen: Screen) => void;
}

interface HeaderState {
  EMPLOYEEID: string;
  ORDERDATE: string;
  REQUIREDDATE: string;
  SHIPVIA: string;
  FREIGHT: string;
  SHIPNAME: string;
  SHIPADDRESS: string;
  SHIPCITY: string;
  SHIPREGION: string;
  SHIPPOSTALCODE: string;
  SHIPCOUNTRY: string;
}

const SALESPERSON_KEY = 'northwind.orderEntry.salesperson';

function rememberedSalesperson(): string {
  try {
    return localStorage.getItem(SALESPERSON_KEY) ?? '';
  } catch {
    return '';
  }
}

function newHeader(): HeaderState {
  return {
    EMPLOYEEID: rememberedSalesperson(),
    ORDERDATE: todayIso(),
    REQUIREDDATE: todayIso(14),
    SHIPVIA: '',
    FREIGHT: '0.00',
    SHIPNAME: '',
    SHIPADDRESS: '',
    SHIPCITY: '',
    SHIPREGION: '',
    SHIPPOSTALCODE: '',
    SHIPCOUNTRY: '',
  };
}

const lineAmount = (l: DraftLine) => {
  const price = Number(l.UNITPRICE) || 0;
  const qty = Number(l.QUANTITY) || 0;
  const disc = (Number(l.DISCOUNTPCT) || 0) / 100;
  return Math.round(price * qty * (1 - disc) * 100) / 100;
};

function lineErrors(l: DraftLine): string[] {
  const errs: string[] = [];
  const qty = Number(l.QUANTITY);
  if (!Number.isInteger(qty) || qty < 1 || qty > 32767) errs.push('Quantity must be a whole number from 1 to 32767');
  const price = Number(l.UNITPRICE);
  if (l.UNITPRICE.trim() === '' || !Number.isFinite(price) || price < 0) errs.push('Unit price must be 0 or more');
  const disc = Number(l.DISCOUNTPCT || 0);
  if (!Number.isFinite(disc) || disc < 0 || disc > 100) errs.push('Discount must be between 0 and 100%');
  return errs;
}

/**
 * Order Entry panel for customer service representatives.
 *
 * Left: find the customer, see their details, previous orders and most-ordered
 * products. Right: order header, ship-to address, order lines and totals.
 */
export function OrderEntry({ initialCustomerId, onNavigate }: OrderEntryProps) {
  const [customerId, setCustomerId] = useState<string | null>(initialCustomerId ?? null);
  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [header, setHeader] = useState<HeaderState>(newHeader);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [employees, setEmployees] = useState<LookupItem[]>([]);
  const [shippers, setShippers] = useState<LookupItem[]>([]);

  const [showProducts, setShowProducts] = useState(false);
  const [showShipTo, setShowShipTo] = useState(false);
  const [viewOrderId, setViewOrderId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<OrderView | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const shipToFor = useRef<string | null>(null);

  useEffect(() => {
    getLookup('employees').then(setEmployees).catch(() => setEmployees([]));
    getLookup('shippers').then(setShippers).catch(() => setShippers([]));
  }, []);

  // ─────────────── customer ───────────────

  const selectCustomer = (id: string) => {
    if (lines.length && customerId && id !== customerId) {
      setNotice('Customer changed — the order lines were kept. Review prices and the ship-to address.');
    }
    setCreated(null);
    setCustomerId(id);
  };

  /** Default the ship-to address from the customer, once per customer. */
  const onCustomerLoaded = (summary: CustomerSummary) => {
    setCustomer(summary);
    const c = summary.customer;
    if (shipToFor.current === c.CUSTOMERID) return;
    shipToFor.current = String(c.CUSTOMERID);
    const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    setHeader((h) => ({
      ...h,
      SHIPNAME: s(c.COMPANYNAME).slice(0, 40),
      SHIPADDRESS: s(c.ADDRESS),
      SHIPCITY: s(c.CITY),
      SHIPREGION: s(c.REGION),
      SHIPPOSTALCODE: s(c.POSTALCODE),
      SHIPCOUNTRY: s(c.COUNTRY),
    }));
  };

  const resetShipTo = () => {
    shipToFor.current = null;
    if (customer) onCustomerLoaded(customer);
  };

  // ─────────────── lines ───────────────

  const addProduct = (p: { PRODUCTID: number; PRODUCTNAME: string; QUANTITYPERUNIT: string | null; UNITPRICE: number; UNITSINSTOCK: number }, qty = 1, discountPct = 0) => {
    setCreated(null);
    setLines((prev) => {
      const existing = prev.find((l) => l.PRODUCTID === p.PRODUCTID);
      if (existing) {
        return prev.map((l) =>
          l.PRODUCTID === p.PRODUCTID ? { ...l, QUANTITY: String((Number(l.QUANTITY) || 0) + qty) } : l
        );
      }
      return [
        ...prev,
        {
          PRODUCTID: p.PRODUCTID,
          PRODUCTNAME: p.PRODUCTNAME,
          QUANTITYPERUNIT: p.QUANTITYPERUNIT,
          LISTPRICE: p.UNITPRICE,
          UNITSINSTOCK: p.UNITSINSTOCK,
          UNITPRICE: p.UNITPRICE.toFixed(2),
          QUANTITY: String(qty),
          DISCOUNTPCT: String(discountPct),
        },
      ];
    });
  };

  const copyLines = (order: OrderView) => {
    const usable = order.lines.filter((l) => !l.DISCONTINUED);
    for (const l of usable) {
      addProduct(
        { PRODUCTID: l.PRODUCTID, PRODUCTNAME: l.PRODUCTNAME ?? `Product ${l.PRODUCTID}`, QUANTITYPERUNIT: l.QUANTITYPERUNIT, UNITPRICE: l.LISTPRICE, UNITSINSTOCK: l.UNITSINSTOCK },
        l.QUANTITY,
        Math.round(l.DISCOUNT * 10000) / 100
      );
    }
    const skipped = order.lines.length - usable.length;
    setNotice(
      `Copied ${usable.length} line(s) from order ${order.header.ORDERID} at current list prices.` +
        (skipped ? ` ${skipped} discontinued product(s) were skipped.` : '')
    );
  };

  const updateLine = (id: number, field: 'UNITPRICE' | 'QUANTITY' | 'DISCOUNTPCT', value: string) =>
    setLines((prev) => prev.map((l) => (l.PRODUCTID === id ? { ...l, [field]: value } : l)));

  const removeLine = (id: number) => setLines((prev) => prev.filter((l) => l.PRODUCTID !== id));

  const addedIds = useMemo(() => new Set(lines.map((l) => l.PRODUCTID)), [lines]);

  // ─────────────── totals & validation ───────────────

  const subtotal = Math.round(lines.reduce((s, l) => s + lineAmount(l), 0) * 100) / 100;
  const freight = Number(header.FREIGHT) || 0;
  const total = Math.round((subtotal + freight) * 100) / 100;
  const totalQty = lines.reduce((s, l) => s + (Number(l.QUANTITY) || 0), 0);

  const headerErrors: Partial<Record<keyof HeaderState | 'customer' | 'lines', string>> = {};
  if (!customerId) headerErrors.customer = 'Select a customer';
  if (!header.EMPLOYEEID) headerErrors.EMPLOYEEID = 'Select the salesperson';
  if (!header.SHIPVIA) headerErrors.SHIPVIA = 'Select a shipper';
  if (!header.ORDERDATE) headerErrors.ORDERDATE = 'Order date is required';
  if (header.REQUIREDDATE && header.ORDERDATE && header.REQUIREDDATE < header.ORDERDATE)
    headerErrors.REQUIREDDATE = 'Required date cannot be before the order date';
  if (header.FREIGHT.trim() !== '' && (!Number.isFinite(Number(header.FREIGHT)) || Number(header.FREIGHT) < 0))
    headerErrors.FREIGHT = 'Freight must be 0 or more';
  if (!lines.length) headerErrors.lines = 'Add at least one product';
  const anyLineErrors = lines.some((l) => lineErrors(l).length > 0);
  const valid = Object.keys(headerErrors).length === 0 && !anyLineErrors;
  const show = (k: keyof typeof headerErrors) => attempted && !!headerErrors[k];

  const setField = (field: keyof HeaderState, value: string) => {
    setHeader((h) => ({ ...h, [field]: value }));
    if (field === 'EMPLOYEEID') {
      try {
        localStorage.setItem(SALESPERSON_KEY, value);
      } catch {
        /* storage unavailable — ignore */
      }
    }
  };

  const handlePlaceOrder = () => {
    setAttempted(true);
    setError(null);
    if (!valid) {
      setError('Please correct the highlighted fields before placing the order.');
      return;
    }
    setConfirming(true);
  };

  const submitOrder = async () => {
    if (!customerId) return;
    setSubmitting(true);
    setError(null);
    const request: NewOrderRequest = {
      CUSTOMERID: customerId,
      EMPLOYEEID: Number(header.EMPLOYEEID),
      ORDERDATE: header.ORDERDATE,
      REQUIREDDATE: header.REQUIREDDATE || null,
      SHIPVIA: Number(header.SHIPVIA),
      FREIGHT: freight,
      SHIPNAME: header.SHIPNAME,
      SHIPADDRESS: header.SHIPADDRESS,
      SHIPCITY: header.SHIPCITY,
      SHIPREGION: header.SHIPREGION,
      SHIPPOSTALCODE: header.SHIPPOSTALCODE,
      SHIPCOUNTRY: header.SHIPCOUNTRY,
      lines: lines.map((l) => ({
        PRODUCTID: l.PRODUCTID,
        UNITPRICE: Number(l.UNITPRICE),
        QUANTITY: Number(l.QUANTITY),
        DISCOUNT: Math.round((Number(l.DISCOUNTPCT) || 0) * 100) / 10000,
      })),
    };
    try {
      const order = await createOrder(request);
      setCreated(order);
      setLines([]);
      setAttempted(false);
      setNotice(null);
      setHeader((h) => ({ ...newHeader(), EMPLOYEEID: h.EMPLOYEEID, SHIPNAME: h.SHIPNAME, SHIPADDRESS: h.SHIPADDRESS, SHIPCITY: h.SHIPCITY, SHIPREGION: h.SHIPREGION, SHIPPOSTALCODE: h.SHIPPOSTALCODE, SHIPCOUNTRY: h.SHIPCOUNTRY }));
      setRefreshToken((t) => t + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  };

  const clearOrder = () => {
    setLines([]);
    setHeader((h) => ({ ...newHeader(), EMPLOYEEID: h.EMPLOYEEID }));
    shipToFor.current = null;
    if (customer) onCustomerLoaded(customer);
    setAttempted(false);
    setError(null);
    setNotice(null);
  };

  const newCustomer = () => {
    clearOrder();
    setCustomerId(null);
    setCustomer(null);
    setCreated(null);
    shipToFor.current = null;
  };

  // ─────────────── render ───────────────

  return (
    <>
      {created && (
        <div className="alert alert-success d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <strong>Order {created.header.ORDERID} placed</strong> for {created.header.CUSTOMERNAME} — {created.lines.length} line(s),
            total {formatMoney(created.totals.total)}.
          </div>
          <div className="d-flex gap-2">
            <Button size="sm" variant="success" onClick={() => setViewOrderId(created.header.ORDERID)}>
              View Order
            </Button>
            <Button size="sm" variant="outline-success" onClick={() => setCreated(null)}>
              Another Order for This Customer
            </Button>
            <Button size="sm" variant="outline-success" onClick={newCustomer}>
              New Customer
            </Button>
          </div>
        </div>
      )}
      {error && <Alert variant="danger" message={error} onClose={() => setError(null)} />}
      {notice && <Alert variant="info" message={notice} onClose={() => setNotice(null)} />}

      <Row className="g-3">
        {/* ─────────── Customer ─────────── */}
        <Col xl={5}>
          <Card className={`mb-3 ${show('customer') ? 'border-danger' : ''}`}>
            <Card.Body className="py-2">
              <Form.Label className="small fw-semibold mb-1">1. Customer</Form.Label>
              <CustomerSearch onSelect={selectCustomer} autoFocus={!customerId} placeholder={customerId ? 'Change customer...' : undefined} />
              {show('customer') && <div className="text-danger small mt-1">{headerErrors.customer}</div>}
            </Card.Body>
          </Card>

          {customerId ? (
            <CustomerPanel
              key={customerId}
              customerId={customerId}
              compact
              refreshToken={refreshToken}
              onLoaded={onCustomerLoaded}
              onViewOrder={setViewOrderId}
              onAddProduct={(f) => addProduct(f)}
              actions={
                <Button size="sm" variant="outline-secondary" onClick={() => onNavigate({ kind: 'customerInquiry', customerId })}>
                  Full Inquiry
                </Button>
              }
            />
          ) : (
            <Card className="text-center text-muted py-5">
              <Card.Body>
                <div style={{ fontSize: '2.5rem' }}>🏢</div>
                Search for the customer to start an order.
                <br />
                <small>Their details, previous orders and most-ordered products will appear here.</small>
              </Card.Body>
            </Card>
          )}
        </Col>

        {/* ─────────── Order ─────────── */}
        <Col xl={7}>
          <Card className="shadow-sm">
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h5 className="mb-0">🛒 New Order {customer && <small className="text-muted">for {customer.customer.COMPANYNAME}</small>}</h5>
              <Button size="sm" variant="outline-secondary" onClick={clearOrder} disabled={submitting}>
                Clear
              </Button>
            </Card.Header>
            <Card.Body>
              <Form.Label className="small fw-semibold">2. Order details</Form.Label>
              <Row className="g-2 mb-2">
                <Col md={4}>
                  <Form.Group controlId="oe-salesperson">
                    <Form.Label className="small mb-0">Salesperson *</Form.Label>
                    <Form.Select size="sm" value={header.EMPLOYEEID} isInvalid={show('EMPLOYEEID')} onChange={(e) => setField('EMPLOYEEID', e.target.value)}>
                      <option value="">Select...</option>
                      {employees.map((e) => (
                        <option key={e.value} value={e.value}>
                          {e.label}
                        </option>
                      ))}
                    </Form.Select>
                    <Form.Control.Feedback type="invalid">{headerErrors.EMPLOYEEID}</Form.Control.Feedback>
                  </Form.Group>
                </Col>
                <Col md={4}>
                  <Form.Group controlId="oe-orderdate">
                    <Form.Label className="small mb-0">Order Date *</Form.Label>
                    <Form.Control size="sm" type="date" value={header.ORDERDATE} isInvalid={show('ORDERDATE')} onChange={(e) => setField('ORDERDATE', e.target.value)} />
                    <Form.Control.Feedback type="invalid">{headerErrors.ORDERDATE}</Form.Control.Feedback>
                  </Form.Group>
                </Col>
                <Col md={4}>
                  <Form.Group controlId="oe-requireddate">
                    <Form.Label className="small mb-0">Required Date</Form.Label>
                    <Form.Control size="sm" type="date" value={header.REQUIREDDATE} isInvalid={!!headerErrors.REQUIREDDATE} onChange={(e) => setField('REQUIREDDATE', e.target.value)} />
                    <Form.Control.Feedback type="invalid">{headerErrors.REQUIREDDATE}</Form.Control.Feedback>
                  </Form.Group>
                </Col>
                <Col md={4}>
                  <Form.Group controlId="oe-shipvia">
                    <Form.Label className="small mb-0">Ship Via *</Form.Label>
                    <Form.Select size="sm" value={header.SHIPVIA} isInvalid={show('SHIPVIA')} onChange={(e) => setField('SHIPVIA', e.target.value)}>
                      <option value="">Select...</option>
                      {shippers.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </Form.Select>
                    <Form.Control.Feedback type="invalid">{headerErrors.SHIPVIA}</Form.Control.Feedback>
                  </Form.Group>
                </Col>
                <Col md={4}>
                  <Form.Group controlId="oe-freight">
                    <Form.Label className="small mb-0">Freight</Form.Label>
                    <InputGroup size="sm" hasValidation>
                      <InputGroup.Text>$</InputGroup.Text>
                      <Form.Control type="number" step="0.01" min={0} value={header.FREIGHT} isInvalid={!!headerErrors.FREIGHT} onChange={(e) => setField('FREIGHT', e.target.value)} />
                      <Form.Control.Feedback type="invalid">{headerErrors.FREIGHT}</Form.Control.Feedback>
                    </InputGroup>
                  </Form.Group>
                </Col>
                <Col md={4} className="d-flex align-items-end">
                  <Button size="sm" variant="link" className="px-0" onClick={() => setShowShipTo((v) => !v)} aria-expanded={showShipTo}>
                    {showShipTo ? '▾' : '▸'} Ship to: {header.SHIPNAME ? `${header.SHIPCITY || header.SHIPNAME}, ${header.SHIPCOUNTRY}` : '(not set)'}
                  </Button>
                </Col>
              </Row>

              <Collapse in={showShipTo}>
                <div>
                  <div className="border rounded p-2 mb-3 bg-light">
                    <Row className="g-2">
                      {(
                        [
                          ['SHIPNAME', 'Ship Name', 40, 6],
                          ['SHIPADDRESS', 'Address', 60, 6],
                          ['SHIPCITY', 'City', 15, 3],
                          ['SHIPREGION', 'Region', 15, 3],
                          ['SHIPPOSTALCODE', 'Postal Code', 10, 3],
                          ['SHIPCOUNTRY', 'Country', 15, 3],
                        ] as const
                      ).map(([field, label, max, width]) => (
                        <Col md={width} key={field}>
                          <Form.Group controlId={`oe-${field}`}>
                            <Form.Label className="small mb-0">{label}</Form.Label>
                            <Form.Control size="sm" value={header[field]} maxLength={max} onChange={(e) => setField(field, e.target.value)} />
                          </Form.Group>
                        </Col>
                      ))}
                    </Row>
                    <Button size="sm" variant="link" className="px-0 mt-1" onClick={resetShipTo} disabled={!customer}>
                      Reset to customer address
                    </Button>
                  </div>
                </div>
              </Collapse>

              <div className="d-flex justify-content-between align-items-center mt-3 mb-2">
                <Form.Label className="small fw-semibold mb-0">3. Order lines</Form.Label>
                <Button size="sm" variant="primary" onClick={() => setShowProducts(true)}>
                  + Add Products
                </Button>
              </div>

              {lines.length === 0 ? (
                <div className={`text-center text-muted border rounded py-4 small ${show('lines') ? 'border-danger text-danger' : ''}`}>
                  No products yet. Use <strong>Add Products</strong> to search the catalogue, or add from the customer's
                  <em> Frequently Ordered</em> tab or a previous order.
                </div>
              ) : (
                <Table size="sm" responsive className="align-middle small">
                  <thead className="table-light">
                    <tr>
                      <th>Product</th>
                      <th style={{ width: 110 }} className="text-end">
                        Unit Price
                      </th>
                      <th style={{ width: 90 }} className="text-end">
                        Qty
                      </th>
                      <th style={{ width: 90 }} className="text-end">
                        Disc %
                      </th>
                      <th style={{ width: 110 }} className="text-end">
                        Extended
                      </th>
                      <th style={{ width: 1 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const errs = attempted ? lineErrors(l) : [];
                      const qty = Number(l.QUANTITY) || 0;
                      const priceChanged = Math.abs((Number(l.UNITPRICE) || 0) - l.LISTPRICE) > 0.004;
                      return (
                        <tr key={l.PRODUCTID}>
                          <td>
                            <div className="fw-semibold">{l.PRODUCTNAME}</div>
                            <div className="text-muted">
                              #{l.PRODUCTID} · {l.QUANTITYPERUNIT} · list {formatMoney(l.LISTPRICE)}
                            </div>
                            {qty > l.UNITSINSTOCK && (
                              <Badge bg="warning" text="dark" className="mt-1">
                                Only {l.UNITSINSTOCK} in stock
                              </Badge>
                            )}
                            {errs.map((m) => (
                              <div key={m} className="text-danger">
                                {m}
                              </div>
                            ))}
                          </td>
                          <td>
                            <Form.Control
                              size="sm"
                              type="number"
                              step="0.01"
                              min={0}
                              className={`text-end ${priceChanged ? 'border-info' : ''}`}
                              value={l.UNITPRICE}
                              onChange={(e) => updateLine(l.PRODUCTID, 'UNITPRICE', e.target.value)}
                              aria-label={`Unit price for ${l.PRODUCTNAME}`}
                              title={priceChanged ? 'Price differs from list price' : undefined}
                            />
                          </td>
                          <td>
                            <Form.Control
                              size="sm"
                              type="number"
                              step="1"
                              min={1}
                              className="text-end"
                              value={l.QUANTITY}
                              onChange={(e) => updateLine(l.PRODUCTID, 'QUANTITY', e.target.value)}
                              aria-label={`Quantity for ${l.PRODUCTNAME}`}
                            />
                          </td>
                          <td>
                            <Form.Control
                              size="sm"
                              type="number"
                              step="1"
                              min={0}
                              max={100}
                              className="text-end"
                              value={l.DISCOUNTPCT}
                              onChange={(e) => updateLine(l.PRODUCTID, 'DISCOUNTPCT', e.target.value)}
                              aria-label={`Discount percent for ${l.PRODUCTNAME}`}
                            />
                          </td>
                          <td className="text-end fw-semibold">{formatMoney(lineAmount(l))}</td>
                          <td>
                            <Button size="sm" variant="outline-danger" onClick={() => removeLine(l.PRODUCTID)} aria-label={`Remove ${l.PRODUCTNAME}`}>
                              ✕
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}

              <Row className="justify-content-end">
                <Col md={6} lg={5}>
                  <Table size="sm" className="mb-3">
                    <tbody>
                      <tr>
                        <td className="text-muted">
                          Subtotal ({lines.length} line{lines.length === 1 ? '' : 's'}, {totalQty} units)
                        </td>
                        <td className="text-end">{formatMoney(subtotal)}</td>
                      </tr>
                      <tr>
                        <td className="text-muted">Freight</td>
                        <td className="text-end">{formatMoney(freight)}</td>
                      </tr>
                      <tr className="fw-bold fs-6">
                        <td>Order Total</td>
                        <td className="text-end">{formatMoney(total)}</td>
                      </tr>
                    </tbody>
                  </Table>
                </Col>
              </Row>

              <div className="d-flex justify-content-end gap-2">
                <Button variant="success" size="lg" onClick={handlePlaceOrder} disabled={submitting}>
                  {submitting ? 'Placing order...' : 'Place Order'}
                </Button>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <ProductLookupModal show={showProducts} addedIds={addedIds} onAdd={(p) => addProduct(p)} onClose={() => setShowProducts(false)} />

      <OrderViewModal orderId={viewOrderId} onClose={() => setViewOrderId(null)} onCopyLines={created && viewOrderId === created.header.ORDERID ? undefined : copyLines} />

      <ConfirmModal
        show={confirming}
        title="Place Order"
        confirmLabel="Place Order"
        confirmVariant="primary"
        message={`Place an order for ${customer?.customer.COMPANYNAME ?? customerId}: ${lines.length} line(s), ${totalQty} units, total ${formatMoney(total)}?`}
        onConfirm={submitOrder}
        onCancel={() => setConfirming(false)}
        loading={submitting}
      />
    </>
  );
}
