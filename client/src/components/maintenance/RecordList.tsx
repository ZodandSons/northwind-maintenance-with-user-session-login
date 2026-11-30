import { useState, FormEvent } from 'react';
import { Table, Button, Card, Form, InputGroup, Row, Col, Badge } from 'react-bootstrap';
import { ColumnMeta, DbRecord, LookupItem, TableMeta } from '../../types/meta';
import { Pagination } from '../common/Pagination';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { formatField } from '../../utils/format';

interface RecordListProps {
  def: TableMeta;
  records: DbRecord[];
  lookups: Record<string, LookupItem[]>;
  loading: boolean;
  currentPage: number;
  totalPages: number;
  total: number;
  searchQuery: string;
  filters: Record<string, string>;
  sort?: string;
  dir: 'asc' | 'desc';
  onSearch: (query: string) => void;
  onFilterChange: (filters: Record<string, string>) => void;
  onSort: (column: string) => void;
  onPageChange: (page: number) => void;
  onView: (record: DbRecord) => void;
  onEdit: (record: DbRecord) => void;
  onDelete: (record: DbRecord) => void;
  onCreate: () => void;
}

const RIGHT_ALIGNED = new Set(['integer', 'smallint', 'decimal', 'money', 'real', 'percent']);

export function recordTitle(def: TableMeta, record: DbRecord, lookups: Record<string, LookupItem[]>): string {
  const nameCol = def.columns.find((c) => !c.pk && (c.type === 'varchar' || c.type === 'char'));
  const keys = def.columns.filter((c) => c.pk).map((c) => formatField(c, record[c.name], lookups));
  return nameCol && record[nameCol.name] ? `${keys.join(' / ')} – ${record[nameCol.name]}` : keys.join(' / ');
}

export function RecordList({
  def,
  records,
  lookups,
  loading,
  currentPage,
  totalPages,
  total,
  searchQuery,
  filters,
  sort,
  dir,
  onSearch,
  onFilterChange,
  onSort,
  onPageChange,
  onView,
  onEdit,
  onDelete,
  onCreate,
}: RecordListProps) {
  const [searchInput, setSearchInput] = useState(searchQuery);

  const columns = def.columns.filter((c) => c.listed);
  const filterColumns = def.columns.filter((c) => c.references && lookups[c.references]).slice(0, 3);
  const searchLabels = def.columns.filter((c) => c.searchable || (c.pk && c.type !== 'clob')).map((c) => c.label.toLowerCase());

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(searchInput);
  };

  const handleClear = () => {
    setSearchInput('');
    onSearch('');
  };

  const sortIndicator = (col: ColumnMeta) => (sort === col.name ? (dir === 'asc' ? ' ▲' : ' ▼') : '');

  return (
    <Card>
      <Card.Header>
        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <h5 className="mb-0">
              {def.icon} {def.label}
            </h5>
            <small className="text-muted">{def.description}</small>
          </div>
          <Button variant="primary" size="sm" onClick={onCreate}>
            New {def.singular}
          </Button>
        </div>
      </Card.Header>
      <Card.Body>
        <Form onSubmit={handleSearchSubmit} className="mb-3">
          <InputGroup>
            <Form.Control
              type="text"
              placeholder={`Search by ${searchLabels.join(', ')}...`}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Button variant="outline-secondary" type="submit">
              Search
            </Button>
            {searchQuery && (
              <Button variant="outline-secondary" onClick={handleClear}>
                Clear
              </Button>
            )}
          </InputGroup>
        </Form>

        {filterColumns.length > 0 && (
          <Row className="g-2 mb-3">
            {filterColumns.map((col) => (
              <Col md={4} key={col.name}>
                <Form.Select
                  size="sm"
                  aria-label={`Filter by ${col.label}`}
                  value={filters[col.name] ?? ''}
                  onChange={(e) => onFilterChange({ ...filters, [col.name]: e.target.value })}
                >
                  <option value="">{col.label}: all</option>
                  {lookups[col.references!].map((item) => (
                    <option key={String(item.value)} value={String(item.value)}>
                      {item.label}
                    </option>
                  ))}
                </Form.Select>
              </Col>
            ))}
          </Row>
        )}

        {loading ? (
          <LoadingSpinner message={`Loading ${def.label.toLowerCase()}...`} />
        ) : records.length === 0 ? (
          <p className="text-muted text-center py-4">
            {searchQuery || Object.values(filters).some(Boolean)
              ? `No ${def.label.toLowerCase()} match your search.`
              : `No ${def.label.toLowerCase()} found.`}
          </p>
        ) : (
          <>
            <div className="small text-muted mb-2">
              {total.toLocaleString()} record{total === 1 ? '' : 's'}
            </div>
            <Table striped bordered hover responsive size="sm" className="align-middle">
              <thead className="table-light">
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.name}
                      role="button"
                      onClick={() => onSort(col.name)}
                      className={`text-nowrap ${RIGHT_ALIGNED.has(col.type) && !col.references ? 'text-end' : ''}`}
                      title={`Sort by ${col.label}`}
                    >
                      {col.label}
                      {sortIndicator(col)}
                    </th>
                  ))}
                  <th className="text-nowrap" style={{ width: 1 }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={def.columns.filter((c) => c.pk).map((c) => String(record[c.name])).join('|')}>
                    {columns.map((col) => (
                      <td
                        key={col.name}
                        className={RIGHT_ALIGNED.has(col.type) && !col.references ? 'text-end' : ''}
                      >
                        {col.type === 'boolean' ? (
                          record[col.name] ? (
                            <Badge bg="warning" text="dark">
                              Yes
                            </Badge>
                          ) : (
                            <span className="text-muted">No</span>
                          )
                        ) : (
                          formatField(col, record[col.name], lookups)
                        )}
                      </td>
                    ))}
                    <td className="text-nowrap">
                      <Button variant="outline-primary" size="sm" className="me-1" onClick={() => onView(record)}>
                        View
                      </Button>
                      <Button variant="outline-secondary" size="sm" className="me-1" onClick={() => onEdit(record)}>
                        Edit
                      </Button>
                      <Button variant="outline-danger" size="sm" onClick={() => onDelete(record)}>
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={onPageChange} />
          </>
        )}
      </Card.Body>
    </Card>
  );
}
