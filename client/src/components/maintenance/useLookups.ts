import { useEffect, useState } from 'react';
import { LookupItem, TableMeta } from '../../types/meta';
import { getLookup } from '../../api/tableApi';

/**
 * Loads the drop-down lists for every foreign-key column of a table
 * (e.g. Customers, Employees and Shippers for the Orders screen).
 */
export function useLookups(def: TableMeta) {
  const [lookups, setLookups] = useState<Record<string, LookupItem[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refs = Array.from(new Set(def.columns.map((c) => c.references).filter((r): r is string => !!r)));
    if (!refs.length) return;

    Promise.all(refs.map(async (r) => [r, await getLookup(r)] as const))
      .then((entries) => {
        if (!cancelled) setLookups(Object.fromEntries(entries));
      })
      .catch(() => {
        if (!cancelled) setError('Some drop-down lists could not be loaded; related fields show raw key values.');
      });

    return () => {
      cancelled = true;
    };
  }, [def]);

  return { lookups, lookupError: error };
}
