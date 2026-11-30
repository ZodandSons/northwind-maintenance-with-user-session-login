import { Card, Row, Col, Button } from 'react-bootstrap';
import { DbRecord, LookupItem, TableMeta } from '../../types/meta';
import { formatField } from '../../utils/format';

interface RecordDetailProps {
  def: TableMeta;
  record: DbRecord;
  lookups: Record<string, LookupItem[]>;
  onEdit: () => void;
  onBack: () => void;
  /** Optional extra action, e.g. "View full order" on the Orders screen */
  extraAction?: { label: string; onClick: () => void };
}

export function RecordDetail({ def, record, lookups, onEdit, onBack, extraAction }: RecordDetailProps) {
  const fields = def.columns.filter((c) => c.type !== 'clob');
  const longFields = def.columns.filter((c) => c.type === 'clob');
  const half = Math.ceil(fields.length / 2);

  const renderList = (cols: typeof fields) => (
    <dl className="mb-0">
      {cols.map((col) => (
        <div key={col.name} className="mb-2">
          <dt className="small text-muted fw-normal">{col.label}</dt>
          <dd className="mb-0">{formatField(col, record[col.name], lookups)}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <Card>
      <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <h5 className="mb-0">{def.singular} Details</h5>
        <div className="d-flex gap-2">
          <Button variant="outline-secondary" size="sm" onClick={onBack}>
            Back to List
          </Button>
          {extraAction && (
            <Button variant="outline-primary" size="sm" onClick={extraAction.onClick}>
              {extraAction.label}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onEdit}>
            Edit
          </Button>
        </div>
      </Card.Header>
      <Card.Body>
        <Row>
          <Col md={6}>{renderList(fields.slice(0, half))}</Col>
          <Col md={6}>{renderList(fields.slice(half))}</Col>
        </Row>
        {longFields.map((col) => (
          <div key={col.name} className="mt-3">
            <div className="small text-muted">{col.label}</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{(record[col.name] as string) || '-'}</div>
          </div>
        ))}
      </Card.Body>
    </Card>
  );
}
