import { useEffect, useRef, useState, KeyboardEvent } from 'react';
import { Form, ListGroup, Spinner, InputGroup, Button } from 'react-bootstrap';
import { DbRecord } from '../../types/meta';
import { listRecords } from '../../api/tableApi';
import { getErrorMessage } from '../../api/http';

interface CustomerSearchProps {
  onSelect: (customerId: string) => void;
  autoFocus?: boolean;
  placeholder?: string;
}

/**
 * Type-ahead customer lookup. Searches customer ID, company, contact, city,
 * country and phone as the user types.
 */
export function CustomerSearch({ onSelect, autoFocus, placeholder }: CustomerSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DbRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      setResults([]);
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listRecords('customers', { q, limit: 10, sort: 'COMPANYNAME' });
        if (id === requestId.current) {
          setResults(res.data);
          setActive(0);
          setOpen(true);
        }
      } catch (e) {
        if (id === requestId.current) setError(getErrorMessage(e));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (r: DbRecord) => {
    onSelect(String(r.CUSTOMERID));
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="position-relative">
      <InputGroup>
        <InputGroup.Text>🔎</InputGroup.Text>
        <Form.Control
          type="search"
          value={query}
          autoFocus={autoFocus}
          placeholder={placeholder ?? 'Find customer by ID, company, contact, city or phone...'}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          aria-label="Customer search"
        />
        {loading && (
          <InputGroup.Text>
            <Spinner animation="border" size="sm" />
          </InputGroup.Text>
        )}
        {query && (
          <Button variant="outline-secondary" onClick={() => setQuery('')}>
            Clear
          </Button>
        )}
      </InputGroup>
      {error && <div className="text-danger small mt-1">{error}</div>}
      {open && query.trim() && !loading && (
        <ListGroup className="position-absolute w-100 shadow" style={{ zIndex: 1050, maxHeight: 360, overflowY: 'auto' }}>
          {results.length === 0 ? (
            <ListGroup.Item className="text-muted small">No customers match "{query}"</ListGroup.Item>
          ) : (
            results.map((r, i) => (
              <ListGroup.Item
                key={String(r.CUSTOMERID)}
                action
                active={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(r)}
              >
                <div className="d-flex justify-content-between">
                  <strong>{r.COMPANYNAME}</strong>
                  <code className={i === active ? 'text-white' : ''}>{r.CUSTOMERID}</code>
                </div>
                <div className={`small ${i === active ? '' : 'text-muted'}`}>
                  {[r.CONTACTNAME, r.CITY, r.COUNTRY, r.PHONE].filter(Boolean).join(' · ')}
                </div>
              </ListGroup.Item>
            ))
          )}
        </ListGroup>
      )}
    </div>
  );
}
