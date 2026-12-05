/**
 * Dane skanera: status modułu AI (`/api/identification/status` przez moduł aparatu)
 * i mediany cen dopasowanych komponentów (`/api/prices/component/{id}`).
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { useApi } from '@/api/useApi';
import type { Medians } from '@/features/market/types';
import { getIdentificationStatus, type ApiError, type IdentificationStatus } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';

import { priceFromInfo } from './logic';

export const scannerKeys = {
  all: ['scanner'] as const,
  status: (serverUrl: string | null) => ['scanner', 'status', serverUrl] as const,
  price: (serverUrl: string | null, componentId: number) => ['scanner', 'price', serverUrl, componentId] as const,
};

/** Błąd modułu aparatu opakowany w `Error` dla TanStack Query. */
export class ScanApiError extends Error {
  readonly apiError: ApiError;

  constructor(apiError: ApiError) {
    super(apiError.message ?? apiError.kind);
    this.name = 'ScanApiError';
    this.apiError = apiError;
  }
}

/** Status identyfikacji. Serwer bez modułu (404) = AI wyłączone. */
export function useIdentificationStatusQuery() {
  const { settings } = useSettings();
  return useQuery({
    queryKey: scannerKeys.status(settings.serverUrl),
    queryFn: async (): Promise<IdentificationStatus> => {
      const result = await getIdentificationStatus();
      if (result.ok) return result.data;
      if (result.error.kind === 'not_found') {
        return { enabled: false, scan_types: ['pcb', 'device'], max_image_mb: 10, provider_type: 'local' };
      }
      throw new ScanApiError(result.error);
    },
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 30_000,
    retry: false,
  });
}

type Api = ReturnType<typeof useApi>;

/** Mediany cen; błąd albo brak mediany = brak wyceny dla tej części. */
export async function fetchComponentPrices(
  queryClient: QueryClient,
  api: Api,
  serverUrl: string | null,
  ids: readonly number[],
): Promise<Map<number, number | null>> {
  const entries = await Promise.all(
    ids.map(async (id) => {
      try {
        const info = await queryClient.fetchQuery({
          queryKey: scannerKeys.price(serverUrl, id),
          queryFn: () => api<{ medians: Medians }>(`/api/prices/component/${id}`),
          staleTime: 5 * 60_000,
        });
        return [id, priceFromInfo(info)] as const;
      } catch {
        return [id, null] as const;
      }
    }),
  );
  return new Map(entries);
}
