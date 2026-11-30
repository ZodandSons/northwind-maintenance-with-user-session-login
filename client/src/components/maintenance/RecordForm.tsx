import { useState, useEffect, FormEvent } from 'react';
import { Card, Form, Button, Row, Col, InputGroup } from 'react-bootstrap';
import { ColumnMeta, DbRecord, LookupItem, TableMeta } from '../../types/meta';
import { getNextKey } from '../../api/tableApi';

interface RecordFormProps {
  def: TableMeta;
  record?: DbRecord;
  lookups: Record<string, LookupItem[]>;
  /** Field errors returned by the server, keyed by column name */
  serverErrors?: Record<string, string>;
  onSubmit: (data: DbRecord) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

type FormValues = Record<string, string | boolean>;

const NUMERIC = new Set(['integer', 'smallint', 'decimal', 'money', 'real', 'percent']);

/** Record value → form input value */
function toInput(col: ColumnMeta, value: unknown): string | boolean {
  if (col.type === 'boolean') return value === true || value === 1;
  if (value === null || value === undefined) return '';
  if (col.type === 'percent') return String(Math.round(Number(value) * 10000) / 100);
  return String(value);
}

function emptyValues(def: TableMeta): FormValues {
  const values: FormValues = {};
  for (const col of def.columns) {
    if (col.type === 'boolean') values[col.name] = Number(col.defaultValue ?? 0) === 1;
    else if (col.defaultValue !== undefined && col.defaultValue !== ' ') values[col.name] = toInput(col, col.defaultValue) as string;
    else values[col.name] = '';
  }
  return values;
}

function recordValues(def: TableMeta, record: DbRecord): FormValues {
  const v: FormValues = {};
  for (const col of def.columns) v[col.name] = toInput(col, record[col.name]);
  return v;
}

export function RecordForm({ def, record, lookups, serverErrors, onSubmit, onCancel, loading = false }: RecordFormProps) {
  const isEdit = !!record;
  const [values, setValues] = useState<FormValues>(() => (record ? recordValues(def, record) : emptyValues(def)));
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (record) {
      setValues(recordValues(def, record));
    } else {
      setValues(emptyValues(def));
      // Suggest the next key for user-supplied integer keys (Employees, Regions)
      const suggest = def.columns.find((c) => c.pk && c.suggestNext);
      if (suggest) {
        getNextKey(def.key)
          .then((next) => next !== null && setValues((prev) => (prev[suggest.name] ? prev : { ...prev, [suggest.name]: String(next) })))
          .catch(() => undefined);
      }
    }
  }, [def, record]);

  useEffect(() => {
    if (serverErrors) setErrors((prev) => ({ ...prev, ...serverErrors }));
  }, [serverErrors]);

  const editable = def.columns.filter((c) => !(c.identity && !isEdit));

  const handleChange = (name: string, value: string | boolean) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    for (const col of def.columns) {
      if (col.identity || (isEdit && col.pk)) continue;
      const raw = values[col.name];
      if (col.type === 'boolean') continue;
      const text = String(raw ?? '');
      if (!text.trim()) {
        if (col.required && !col.autoUuid && col.defaultValue === undefined) e[col.name] = `${col.label} is required`;
        continue;
      }
      if (col.length && text.length > col.length) e[col.name] = `${col.label} must be ${col.length} characters or less`;
      if (NUMERIC.has(col.type)) {
        const n = Number(text);
        if (!Number.isFinite(n)) e[col.name] = `${col.label} must be a number`;
        else if ((col.type === 'integer' || col.type === 'smallint') && !Number.isInteger(n)) e[col.name] = `${col.label} must be a whole number`;
        else {
          const value = col.type === 'percent' ? n / 100 : n;
          if (col.min !== undefined && value < col.min) e[col.name] = `${col.label} must be at least ${col.type === 'percent' ? col.min * 100 + '%' : col.min}`;
          if (col.max !== undefined && value > col.max) e[col.name] = `${col.label} must be at most ${col.type === 'percent' ? col.max * 100 + '%' : col.max}`;
        }
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const data: DbRecord = {};
    for (const col of def.columns) {
      if (col.identity) continue;
      if (isEdit && col.pk) continue;
      const raw = values[col.name];
      if (col.type === 'boolean') data[col.name] = !!raw;
      else if (String(raw).trim() === '') data[col.name] = null;
      else if (col.type === 'percent') data[col.name] = Number(raw) / 100;
      else if (NUMERIC.has(col.type)) data[col.name] = Number(raw);
      else data[col.name] = String(raw);
    }
    await onSubmit(data);
  };

  const renderInput = (col: ColumnMeta) => {
    const value = values[col.name];
    const disabled = loading || (isEdit && (col.pk || col.identity));
    const invalid = !!errors[col.name];
    const options = col.references ? lookups[col.references] : undefined;

    if (col.type === 'boolean') {
      return (
        <Form.Check
          type="switch"
          id={`f-${col.name}`}
          label={value ? 'Yes' : 'No'}
          checked={!!value}
          disabled={disabled}
          onChange={(e) => handleChange(col.name, e.target.checked)}
        />
      );
    }

    if (options) {
      return (
        <Form.Select
          value={String(value)}
          disabled={disabled}
          isInvalid={invalid}
          onChange={(e) => handleChange(col.name, e.target.value)}
        >
          <option value="">{col.required ? `Select ${col.label.toLowerCase()}...` : '(none)'}</option>
          {options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </Form.Select>
      );
    }

    if (col.type === 'clob') {
      return (
        <Form.Control
          as="textarea"
          rows={4}
          value={String(value)}
          disabled={disabled}
          isInvalid={invalid}
          maxLength={col.length}
          onChange={(e) => handleChange(col.name, e.target.value)}
        />
      );
    }

    if (col.type === 'percent') {
      return (
        <InputGroup hasValidation>
          <Form.Control
            type="number"
            step="0.01"
            min={0}
            max={100}
            value={String(value)}
            disabled={disabled}
            isInvalid={invalid}
            onChange={(e) => handleChange(col.name, e.target.value)}
          />
          <InputGroup.Text>%</InputGroup.Text>
          <Form.Control.Feedback type="invalid">{errors[col.name]}</Form.Control.Feedback>
        </InputGroup>
      );
    }

    const type = col.type === 'date' ? 'date' : NUMERIC.has(col.type) ? 'number' : 'text';
    const step = col.type === 'integer' || col.type === 'smallint' ? '1' : col.type === 'money' ? '0.01' : 'any';
    return (
      <Form.Control
        type={type}
        step={type === 'number' ? step : undefined}
        min={type === 'number' ? col.min : undefined}
        value={String(value)}
        disabled={disabled}
        isInvalid={invalid}
        maxLength={col.length}
        placeholder={col.autoUuid && !isEdit ? 'Generated automatically if left blank' : undefined}
        onChange={(e) => handleChange(col.name, e.target.value)}
      />
    );
  };

  return (
    <Card>
      <Card.Header>
        <h5 className="mb-0">
          {isEdit ? `Edit ${def.singular}` : `New ${def.singular}`}
        </h5>
      </Card.Header>
      <Card.Body>
        <Form onSubmit={handleSubmit} noValidate>
          {!isEdit && def.columns.some((c) => c.identity) && (
            <p className="text-muted small">
              {def.columns.find((c) => c.identity)!.label} is assigned automatically when the record is saved.
            </p>
          )}
          <Row>
            {editable.map((col) => (
              <Col md={col.type === 'clob' ? 12 : 6} key={col.name}>
                <Form.Group className="mb-3" controlId={col.type === 'boolean' ? undefined : `f-${col.name}`}>
                  <Form.Label>
                    {col.label}
                    {col.required && !col.autoUuid && !(isEdit && col.pk) ? ' *' : ''}
                  </Form.Label>
                  {renderInput(col)}
                  {col.type !== 'percent' && (
                    <Form.Control.Feedback type="invalid" className={errors[col.name] ? 'd-block' : undefined}>
                      {errors[col.name]}
                    </Form.Control.Feedback>
                  )}
                  {col.help && !errors[col.name] && <Form.Text muted>{col.help}</Form.Text>}
                </Form.Group>
              </Col>
            ))}
          </Row>

          <div className="d-flex justify-content-end gap-2">
            <Button variant="secondary" onClick={onCancel} disabled={loading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={loading}>
              {loading ? 'Saving...' : isEdit ? 'Update' : 'Create'}
            </Button>
          </div>
        </Form>
      </Card.Body>
    </Card>
  );
}
