import { useState, useEffect, useCallback } from 'react';
import { AxiosError } from 'axios';
import { Alert } from '../common/Alert';
import { ConfirmModal } from '../common/ConfirmModal';
import { RecordList, recordTitle } from './RecordList';
import { RecordForm } from './RecordForm';
import { RecordDetail } from './RecordDetail';
import { OrderViewModal } from '../orderEntry/OrderViewModal';
import { useLookups } from './useLookups';
import { ApiError, DbRecord, TableMeta } from '../../types/meta';
import * as api from '../../api/tableApi';
import { getErrorMessage } from '../../api/http';

type View = 'list' | 'detail' | 'create' | 'edit';

interface TableMaintenanceProps {
  def: TableMeta;
}

/**
 * Generic list / view / create / edit / delete screen for one table.
 * Rendered for every table in the registry; behaviour comes from the metadata.
 */
export function TableMaintenance({ def }: TableMaintenanceProps) {
  const { lookups, lookupError } = useLookups(def);

  const [records, setRecords] = useState<DbRecord[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<string | undefined>(undefined);
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [loading, setLoading] = useState(true);

  const [view, setView] = useState<View>('list');
  const [selected, setSelected] = useState<DbRecord | null>(null);
  const [toDelete, setToDelete] = useState<DbRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [viewOrderId, setViewOrderId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''));
      const result = await api.listRecords(def.key, { page, limit: 20, q: search || undefined, sort, dir, filter: activeFilters });
      setRecords(result.data);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [def.key, page, search, filters, sort, dir]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSort = (column: string) => {
    if (sort === column) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(column);
      setDir('asc');
    }
    setPage(1);
  };

  /** Re-read the full record (list rows omit long text columns) */
  const openRecord = async (record: DbRecord, next: View) => {
    setError(null);
    try {
      const full = await api.getRecord(def.key, api.keyOf(def, record));
      setSelected(full);
      setServerErrors(undefined);
      setView(next);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleSubmit = async (data: DbRecord) => {
    setSubmitting(true);
    setError(null);
    setServerErrors(undefined);
    try {
      if (view === 'create') {
        await api.createRecord(def.key, data);
        setSuccess(`${def.singular} created successfully`);
      } else if (selected) {
        await api.updateRecord(def.key, api.keyOf(def, selected), data);
        setSuccess(`${def.singular} updated successfully`);
      }
      setView('list');
      setSelected(null);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
      // Map server validation details onto the form fields
      const details = (err as AxiosError<ApiError>).response?.data?.details;
      if (details?.length) {
        setServerErrors(Object.fromEntries(details.filter((d) => d.path?.length).map((d) => [String(d.path[0]), d.message])));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!toDelete) return;
    setSubmitting(true);
    try {
      await api.deleteRecord(def.key, api.keyOf(def, toDelete));
      setSuccess(`${def.singular} deleted successfully`);
      setToDelete(null);
      if (records.length === 1 && page > 1) setPage(page - 1);
      else load();
    } catch (err) {
      setToDelete(null);
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {error && <Alert variant="danger" message={error} onClose={() => setError(null)} />}
      {success && <Alert variant="success" message={success} onClose={() => setSuccess(null)} />}
      {lookupError && <Alert variant="warning" message={lookupError} dismissible={false} />}

      {view === 'list' && (
        <RecordList
          def={def}
          records={records}
          lookups={lookups}
          loading={loading}
          currentPage={page}
          totalPages={totalPages}
          total={total}
          searchQuery={search}
          filters={filters}
          sort={sort}
          dir={dir}
          onSearch={(q) => {
            setSearch(q);
            setPage(1);
          }}
          onFilterChange={(f) => {
            setFilters(f);
            setPage(1);
          }}
          onSort={handleSort}
          onPageChange={setPage}
          onView={(r) => openRecord(r, 'detail')}
          onEdit={(r) => openRecord(r, 'edit')}
          onDelete={setToDelete}
          onCreate={() => {
            setSelected(null);
            setServerErrors(undefined);
            setSuccess(null);
            setView('create');
          }}
        />
      )}

      {view === 'detail' && selected && (
        <RecordDetail
          def={def}
          record={selected}
          lookups={lookups}
          onBack={() => setView('list')}
          onEdit={() => setView('edit')}
          extraAction={
            def.key === 'orders' || def.key === 'orderdetails'
              ? { label: 'View Full Order', onClick: () => setViewOrderId(Number(selected.ORDERID)) }
              : undefined
          }
        />
      )}

      {(view === 'create' || view === 'edit') && (
        <RecordForm
          def={def}
          record={view === 'edit' ? selected ?? undefined : undefined}
          lookups={lookups}
          serverErrors={serverErrors}
          onSubmit={handleSubmit}
          onCancel={() => {
            setView(selected && view === 'edit' ? 'detail' : 'list');
            setError(null);
          }}
          loading={submitting}
        />
      )}

      <ConfirmModal
        show={!!toDelete}
        title={`Delete ${def.singular}`}
        message={`Are you sure you want to delete ${def.singular.toLowerCase()} "${toDelete ? recordTitle(def, toDelete, lookups) : ''}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setToDelete(null)}
        loading={submitting}
      />

      <OrderViewModal orderId={viewOrderId} onClose={() => setViewOrderId(null)} />
    </>
  );
}
