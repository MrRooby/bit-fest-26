/**
 * Lokalna historia skanów (działa offline). Odświeża się sama przy każdej zmianie w bazie.
 */
import { useCallback, useEffect, useState } from 'react';

import { deleteScan } from '../scanService';
import type { LocalScan, LocalScanSummary } from '../storage/identificationDb';
import { getScanRepository } from './useIdentificationScan';

export function useScanHistory(limit = 100) {
  const [scans, setScans] = useState<LocalScanSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const repo = await getScanRepository();
    setScans(await repo.listScans(limit));
    setLoading(false);
  }, [limit]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void (async () => {
      const repo = await getScanRepository();
      if (!active) return;
      unsubscribe = repo.subscribe(() => void reload());
      await reload();
    })();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [reload]);

  const remove = useCallback(async (localId: string) => {
    await deleteScan(await getScanRepository(), localId);
  }, []);

  const getScan = useCallback(async (localId: string): Promise<LocalScan | null> => {
    return (await getScanRepository()).getScan(localId);
  }, []);

  return { scans, loading, reload, remove, getScan };
}
