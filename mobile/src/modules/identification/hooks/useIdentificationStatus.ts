/**
 * Czy serwer ma włączony moduł AI (`GET /api/identification/status`).
 * Przy `available === false` GUI blokuje „Nowy skan”, ale historia działa dalej (etap 3, sekcja 3.1).
 */
import { useCallback, useEffect, useState } from 'react';

import { getIdentificationStatus, type ApiError, type IdentificationStatus } from '../../camera';

export function useIdentificationStatus() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<IdentificationStatus | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const apply = useCallback((result: Awaited<ReturnType<typeof getIdentificationStatus>>) => {
    setStatus(result.ok ? result.data : null);
    setError(result.ok ? null : result.error);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    apply(await getIdentificationStatus());
  }, [apply]);

  useEffect(() => {
    let active = true;
    void getIdentificationStatus().then((result) => {
      if (active) apply(result);
    });
    return () => {
      active = false;
    };
  }, [apply]);

  return {
    loading,
    status,
    error,
    /** Skan możliwy: serwer odpowiada i AI jest włączone. */
    available: status?.enabled === true,
    refresh,
  };
}
