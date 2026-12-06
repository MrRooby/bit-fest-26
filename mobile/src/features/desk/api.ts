/**
 * Telemetria panelu bocznego kokpitu: aktywne ogłoszenia (`total` i kilka najnowszych)
 * oraz liczba pozycji w moim zapasie. Klucze zapytań od 'desk'; w trybie offline bez zapytań.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { Page } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import type { Listing } from '@/features/market/types';
import type { InventoryItem } from '@/features/stock/types';

import { DESK_POLL_MS, SIDE_LISTINGS_LIMIT } from './logic';

export const deskKeys = {
  all: ['desk'] as const,
  listings: (server: string | null) => ['desk', 'listings', server] as const,
  inventory: (server: string | null, user: string | null) => ['desk', 'inventory', server, user] as const,
};

function useDeskAccount() {
  const { settings } = useSettings();
  const { serverUrl, username, offline } = settings;
  return { serverUrl, username, online: !offline && !!serverUrl && !!username };
}

/** Najnowsze aktywne ogłoszenia; `total` to liczba wszystkich aktywnych. */
export function useDeskListings() {
  const api = useApi();
  const { serverUrl, online } = useDeskAccount();
  return useQuery({
    queryKey: deskKeys.listings(serverUrl),
    queryFn: () => api<Page<Listing>>('/api/listings', { query: { active: true, limit: SIDE_LISTINGS_LIMIT } }),
    enabled: online,
    refetchInterval: online ? DESK_POLL_MS : false,
    staleTime: 10_000,
  });
}

/** Mój zapas: potrzebny tylko `total`, więc jedna pozycja na stronę. */
export function useDeskInventory() {
  const api = useApi();
  const { serverUrl, username, online } = useDeskAccount();
  return useQuery({
    queryKey: deskKeys.inventory(serverUrl, username),
    queryFn: () => api<Page<InventoryItem>>('/api/inventory', { query: { limit: 1 } }),
    enabled: online,
    refetchInterval: online ? DESK_POLL_MS : false,
    staleTime: 10_000,
  });
}

/**
 * Po przejściu na inny ekran odświeża nieaktualne dane panelu (np. po dodaniu ogłoszenia),
 * bez czekania na kolejne odświeżenie co minutę. Pierwsze wyświetlenie pomija.
 */
export function useDeskRefreshOnNavigate(pathname: string) {
  const queryClient = useQueryClient();
  const { online } = useDeskAccount();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (online) queryClient.refetchQueries({ queryKey: deskKeys.all, stale: true, type: 'active' }).catch(() => {});
  }, [pathname, online, queryClient]);
}
