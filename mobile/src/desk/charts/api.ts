/** Dane wykresów okien produktów: ogłoszenia w promieniu i historia sprzedaży (backend). */
import { useQuery } from '@tanstack/react-query';

import { useApi } from '@/api/useApi';
import type { Listing } from '@/features/market/types';
import { useSettings } from '@/settings/SettingsProvider';

export type ItemKind = 'component' | 'device';

export type Nearby = {
  radius_km: number;
  total: number;
  counts: { give: number; sell: number; trade: number; seek: number };
  nearest: (Listing & { distance_km: number })[];
};

export type Sale = { sold_at: string; price: number; listing_type: string };

export function useNearby(kind: ItemKind, id: number, at: [number, number], radius: number) {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: ['desk', 'nearby', kind, id, at[0], at[1], radius],
    queryFn: () =>
      api<Nearby>('/api/listings/nearby', {
        query: { lat: at[0], lng: at[1], radius_km: radius, limit: 3, [kind === 'device' ? 'device_id' : 'component_id']: id },
      }),
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 30_000,
  });
}

export function usePriceHistory(kind: ItemKind, id: number) {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: ['desk', 'priceHistory', kind, id],
    queryFn: () => api<{ sales: Sale[] }>(`/api/prices/${kind}/${id}/history`).then((r) => r.sales),
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 60_000,
  });
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
