import { useEffect, useState } from 'react';
import { Form, Row, Col, Table, Button, Badge, InputGroup } from 'react-bootstrap';
import { LookupItem, PaginatedResponse } from '../../types/meta';
import { ProductInfo } from '../../types/orderEntry';
import { searchProducts } from '../../api/orderEntryApi';
import { getLookup } from '../../api/tableApi';
import { getErrorMessage } from '../../api/http';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { Pagination } from '../common/Pagination';
import { formatMoney } from '../../utils/format';

interface ProductSearchProps {
  /** Shows an "Add" button per product (Order Entry) */
  onAdd?: (product: ProductInfo) => void;
  /** Row click handler (Product Inquiry) */
  onSelect?: (product: ProductInfo) => void;
  selectedId?: number | null;
  /** Products already on the order — their Add button is shown as "Added" */
  addedIds?: Set<number>;
  autoFocus?: boolean;
  pageSize?: number;
}

export function StockBadge({ product }: { product: Pick<ProductInfo, 'UNITSINSTOCK' | 'REORDERLEVEL' | 'DISCONTINUED'> }) {
  if (product.DISCONTINUED) return <Badge bg="secondary">Discontinued</Badge>;
  if (product.UNITSINSTOCK <= 0) return <Badge bg="danger">Out of stock</Badge>;
  if (product.UNITSINSTOCK <= product.REORDERLEVEL) return <Badge bg="warning" text="dark">Low: {product.UNITSINSTOCK}</Badge>;
  return <Badge bg="success">{product.UNITSINSTOCK} in stock</Badge>;
}

/** Product lookup: search by name / supplier / category / ID, filter by category and stock. */
export function ProductSearch({ onAdd, onSelect, selectedId, addedIds, autoFocus, pageSize = 10 }: ProductSearchProps) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [includeDiscontinued, setIncludeDiscontinued] = useState(!onAdd);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<LookupItem[]>([]);
  const [result, setResult] = useState<PaginatedResponse<ProductInfo> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLookup('categories').then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    searchProducts({
      q: debounced || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      includeDiscontinued,
      inStockOnly,
      page,
      limit: pageSize,
    })
      .then((r) => !cancelled && setResult(r))
      .catch((e) => !cancelled && setError(getErrorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debounced, categoryId, includeDiscontinued, inStockOnly, page, pageSize]);

  return (
    <>
      <Row className="g-2 mb-2 align-items-center">
        <Col md={5}>
          <InputGroup size="sm">
            <InputGroup.Text>🔎</InputGroup.Text>
            <Form.Control
              type="search"
              placeholder="Product name, supplier, category or ID..."
              value={query}
              autoFocus={autoFocus}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Product search"
            />
          </InputGroup>
        </Col>
        <Col md={3}>
          <Form.Select
            size="sm"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Category"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Form.Select>
        </Col>
        <Col md={4} className="d-flex gap-3 small">
          <Form.Check
            type="checkbox"
            id={`instock-${onAdd ? 'oe' : 'pi'}`}
            label="In stock only"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
          />
          <Form.Check
            type="checkbox"
            id={`disc-${onAdd ? 'oe' : 'pi'}`}
            label="Show discontinued"
            checked={includeDiscontinued}
            onChange={(e) => {
              setIncludeDiscontinued(e.target.checked);
              setPage(1);
            }}
          />
        </Col>
      </Row>

      {error && <div className="text-danger small mb-2">{error}</div>}

      {loading && !result ? (
        <LoadingSpinner message="Searching products..." />
      ) : result && result.data.length === 0 ? (
        <p className="text-muted small text-center py-3">No products match your search.</p>
      ) : result ? (
        <div style={{ opacity: loading ? 0.6 : 1 }}>
          <Table size="sm" hover responsive className="align-middle small mb-2">
            <thead className="table-light">
              <tr>
                <th>ID</th>
                <th>Product</th>
                <th>Category</th>
                <th>Supplier</th>
                <th>Qty / Unit</th>
                <th className="text-end">Price</th>
                <th>Stock</th>
                {onAdd && <th />}
              </tr>
            </thead>
            <tbody>
              {result.data.map((p) => {
                const added = addedIds?.has(p.PRODUCTID);
                return (
                  <tr
                    key={p.PRODUCTID}
                    role={onSelect ? 'button' : undefined}
                    onClick={onSelect ? () => onSelect(p) : undefined}
                    className={selectedId === p.PRODUCTID ? 'table-primary' : undefined}
                  >
                    <td>{p.PRODUCTID}</td>
                    <td className="fw-semibold">{p.PRODUCTNAME}</td>
                    <td>{p.CATEGORYNAME}</td>
                    <td>{p.SUPPLIERNAME}</td>
                    <td className="text-muted">{p.QUANTITYPERUNIT}</td>
                    <td className="text-end">{formatMoney(p.UNITPRICE)}</td>
                    <td>
                      <StockBadge product={p} />
                    </td>
                    {onAdd && (
                      <td className="text-end">
                        <Button
                          size="sm"
                          variant={added ? 'success' : 'outline-primary'}
                          disabled={p.DISCONTINUED}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAdd(p);
                          }}
                        >
                          {added ? '+1' : 'Add'}
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <div className="d-flex justify-content-between align-items-center">
            <small className="text-muted">{result.total} product(s)</small>
            <Pagination currentPage={result.page} totalPages={result.totalPages} onPageChange={setPage} />
          </div>
        </div>
      ) : null}
    </>
  );
}
