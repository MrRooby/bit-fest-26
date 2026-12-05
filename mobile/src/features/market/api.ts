/**
 * Zapytania Marketu (TanStack Query). Klucze zaczynają się od 'market';
 * zapis ogłoszenia unieważnia wszystkie, żeby lista i szczegóły się odświeżyły.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Page, UserSummary } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import { componentName, deviceName } from './logic';
import type {
  CatalogComponent,
  CatalogDevice,
  CatalogKind,
  Conversation,
  Listing,
  ListingDetail,
  ListingFault,
  ListingPayload,
  ListingType,
  PriceInfo,
  VoteResult,
} from './types';

export const PAGE_SIZE = 50;

export const marketKeys = {
  all: ['market'] as const,
  listings: (type: ListingType | null, includeClosed: boolean, componentId: number | null, deviceId: number | null) =>
    ['market', 'listings', { type, includeClosed, componentId, deviceId }] as const,
  map: ['market', 'map'] as const,
  listing: (id: number) => ['market', 'listing', id] as const,
  prices: (kind: CatalogKind, id: number) => ['market', 'prices', kind, id] as const,
  catalog: (kind: CatalogKind, q: string) => ['market', 'catalog', kind, q] as const,
  catalogItem: (kind: CatalogKind, id: number) => ['market', 'catalog-item', kind, id] as const,
  users: ['market', 'users'] as const,
  conversations: ['market', 'conversations'] as const,
};

/** Czy zapytania do serwera są dozwolone (tryb offline je wyłącza). */
function useOnline(): boolean {
  const { settings } = useSettings();
  return !settings.offline && !!settings.serverUrl;
}

type ListingsFilter = {
  type: ListingType | null;
  includeClosed: boolean;
  componentId: number | null;
  deviceId: number | null;
  enabled?: boolean;
};

/** Lista ogłoszeń, najnowsze pierwsze, stronami po `PAGE_SIZE`. Domyślnie tylko aktywne. */
export function useListings({ type, includeClosed, componentId, deviceId, enabled = true }: ListingsFilter) {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: marketKeys.listings(type, includeClosed, componentId, deviceId),
    queryFn: ({ pageParam }) =>
      api<Page<Listing>>('/api/listings', {
        query: {
          limit: PAGE_SIZE,
          offset: pageParam,
          type,
          active: includeClosed ? undefined : true,
          component_id: componentId,
          device_id: deviceId,
        },
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.items.length < last.total ? last.offset + last.limit : undefined),
    enabled: online && enabled,
  });
}

/** Aktywne ogłoszenia z lokalizacją (cały świat; mapa zawęzi prostokąt, gdy powstanie). */
export function useMapListings(enabled: boolean) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.map,
    queryFn: () =>
      api<Page<Listing>>('/api/listings/map', {
        query: { min_lat: -90, max_lat: 90, min_lng: -180, max_lng: 180, limit: 200 },
      }),
    enabled: online && enabled,
  });
}

export function useListing(id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.listing(id ?? 0),
    queryFn: () => api<ListingDetail>(`/api/listings/${id}`),
    enabled: online && id != null,
  });
}

/** Wycena przedmiotu z katalogu (podpowiedź ceny w formularzu). */
export function usePrices(kind: CatalogKind | null, id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.prices(kind ?? 'component', id ?? 0),
    queryFn: () => api<PriceInfo>(`/api/prices/${kind}/${id}`),
    enabled: online && kind != null && id != null,
    staleTime: 5 * 60_000,
  });
}

export type CatalogHit = { kind: CatalogKind; id: number; name: string; meta: string | null };

/** Wyszukiwanie w katalogu do wybieraka przedmiotu. */
export function useCatalogSearch(kind: CatalogKind, q: string) {
  const api = useApi();
  const online = useOnline();
  const query = q.trim();
  return useQuery({
    queryKey: marketKeys.catalog(kind, query),
    queryFn: async (): Promise<CatalogHit[]> => {
      if (kind === 'component') {
        const page = await api<Page<CatalogComponent>>('/api/components', { query: { q: query, limit: 8 } });
        return page.items.map((c) => ({
          kind,
          id: c.id,
          name: componentName(c),
          meta: [c.manufacturer, c.category].filter(Boolean).join(' · ') || null,
        }));
      }
      const page = await api<Page<CatalogDevice>>('/api/devices', { query: { q: query, limit: 8 } });
      return page.items.map((d) => ({ kind, id: d.id, name: deviceName(d), meta: d.category }));
    },
    enabled: online && query.length > 0,
    staleTime: 60_000,
  });
}

/** Nazwa przedmiotu z katalogu (gdy formularz dostaje samo id w parametrach trasy). */
export function useCatalogItem(kind: CatalogKind | null, id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.catalogItem(kind ?? 'component', id ?? 0),
    queryFn: async (): Promise<CatalogHit> => {
      if (kind === 'component') {
        const c = await api<CatalogComponent>(`/api/components/${id}`);
        return { kind, id: c.id, name: componentName(c), meta: c.category };
      }
      const d = await api<CatalogDevice>(`/api/devices/${id}`);
      return { kind: 'device', id: d.id, name: deviceName(d), meta: d.category };
    },
    enabled: online && kind != null && id != null,
    staleTime: 5 * 60_000,
  });
}

/** Użytkownicy serwera (wybór kupującego). Backend nie filtruje po nicku, więc filtr jest w aplikacji. */
export function useUsers() {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.users,
    queryFn: () => api<Page<UserSummary>>('/api/users', { query: { limit: 200 } }),
    enabled: online,
    staleTime: 60_000,
  });
}

/** Moje rozmowy z czatu (rozmówcy przy ogłoszeniu trafiają na górę listy kupujących). */
export function useConversations() {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: marketKeys.conversations,
    queryFn: () => api<Page<Conversation>>('/api/messages', { query: { limit: 200 } }),
    enabled: online,
  });
}

function useInvalidateMarket() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: marketKeys.all });
}

/** Nowe ogłoszenie (`id` = null) albo zmiana istniejącego. */
export function useSaveListing() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number | null; payload: ListingPayload }) =>
      id == null
        ? api<ListingDetail>('/api/listings', { method: 'POST', json: payload })
        : api<ListingDetail>(`/api/listings/${id}`, { method: 'PATCH', json: payload }),
    onSuccess: invalidate,
  });
}

export function useCloseListing() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/listings/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useMarkSold() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: ({ id, buyer_username, sold_price }: { id: number; buyer_username: string; sold_price: number }) =>
      api<ListingDetail>(`/api/listings/${id}/sold`, { method: 'POST', json: { buyer_username, sold_price } }),
    onSuccess: invalidate,
  });
}

export function useVoteListing() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (id: number) =>
      api<VoteResult>('/api/votes', { method: 'POST', json: { item_type: 'listing', item_id: id } }),
    onSuccess: invalidate,
  });
}

export function useAddFault() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: ({ listingId, description }: { listingId: number; description: string }) =>
      api<ListingFault>(`/api/listings/${listingId}/faults`, { method: 'POST', json: { description } }),
    onSuccess: invalidate,
  });
}

export function useDeleteFault() {
  const api = useApi();
  const invalidate = useInvalidateMarket();
  return useMutation({
    mutationFn: (faultId: number) => api<void>(`/api/faults/${faultId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

/** Usterki z formularza nowego ogłoszenia, po kolei po jego utworzeniu. */
export function useAddFaults() {
  const api = useApi();
  return async (listingId: number, descriptions: readonly string[]) => {
    for (const description of descriptions) {
      await api<ListingFault>(`/api/listings/${listingId}/faults`, { method: 'POST', json: { description } });
    }
  };
}
