/** Dane wykresów okien produktów: ogłoszenia w promieniu i historia sprzedaży (backend). */
import { useQuery } from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import type { Page } from '@/api/types';
import { useApi } from '@/api/useApi';
import type { Listing } from '@/features/market/types';

import { distanceKm } from '../ui/format';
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
    queryFn: async (): Promise<Nearby> => {
      const field = kind === 'device' ? 'device_id' : 'component_id';
      try {
        return await api<Nearby>('/api/listings/nearby', { query: { lat: at[0], lng: at[1], radius_km: radius, limit: 3, [field]: id } });
      } catch (e) {
        if (!isMissingEndpoint(e)) throw e;
        // Starszy serwer bez /listings/nearby: to samo liczone z aktywnych ogłoszeń przedmiotu.
        const page = await api<Page<Listing>>('/api/listings', { query: { [field]: id, active: true, limit: 200 } });
        const found = page.items
          .filter((l) => l.latitude != null && l.longitude != null)
          .map((l) => ({ ...l, distance_km: distanceKm(at, [l.latitude!, l.longitude!]) }))
          .filter((l) => l.distance_km <= radius)
          .sort((a, b) => a.distance_km - b.distance_km);
        const counts = { give: 0, sell: 0, trade: 0, seek: 0 };
        for (const l of found) counts[l.type] += 1;
        return { radius_km: radius, total: found.length, counts, nearest: found.slice(0, 3) };
      }
    },
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 30_000,
  });
}

export function usePriceHistory(kind: ItemKind, id: number) {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: ['desk', 'priceHistory', kind, id],
    queryFn: async (): Promise<Sale[]> => {
      try {
        return (await api<{ sales: Sale[] }>(`/api/prices/${kind}/${id}/history`)).sales;
      } catch (e) {
        if (!isMissingEndpoint(e)) throw e;
        // Starszy serwer bez historii: sprzedaże z zamkniętych ogłoszeń przedmiotu.
        const field = kind === 'device' ? 'device_id' : 'component_id';
        const page = await api<Page<Listing>>('/api/listings', { query: { [field]: id, active: false, limit: 200 } });
        return page.items
          .filter((l) => l.sold_at && l.sold_price != null)
          .map((l) => ({ sold_at: l.sold_at!, price: l.sold_price!, listing_type: l.type }))
          .sort((a, b) => a.sold_at.localeCompare(b.sold_at));
      }
    },
    enabled: !settings.offline && !!settings.serverUrl,
    staleTime: 60_000,
  });
}

/** Endpoint nieznany serwerowi: 404 albo 422 (ścieżka wpadła w `/listings/{id}`). */
function isMissingEndpoint(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 422);
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
