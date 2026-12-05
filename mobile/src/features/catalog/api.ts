/** Zapytania katalogu (TanStack Query). Klucze zaczynają się od `catalog`. */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Page } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';
import type { TrustRank } from '@/ui/trust';

import { nextOffset, PAGE_SIZE, uniqueCategories } from './logic';
import type {
  ComponentDetail,
  ComponentOut,
  DeviceDetail,
  DeviceOut,
  InstructionOut,
  InstructionSummary,
  ListingOut,
  MissingOut,
  PriceInfo,
  VoteResult,
} from './types';

export const catalogKeys = {
  all: ['catalog'] as const,
  list: (type: string, filters: Record<string, string>) => ['catalog', 'list', type, filters] as const,
  categories: ['catalog', 'categories', 'component'] as const,
  component: (id: number) => ['catalog', 'component', id] as const,
  device: (id: number) => ['catalog', 'device', id] as const,
  instruction: (id: number) => ['catalog', 'instruction', id] as const,
  missing: (id: number, user: string | null) => ['catalog', 'instruction', id, 'missing', user] as const,
  prices: (type: 'component' | 'device', id: number) => ['catalog', 'prices', type, id] as const,
  listings: (type: 'component' | 'device', id: number) => ['catalog', 'listings', type, id] as const,
  instructionsFor: (componentId: number) => ['catalog', 'instructions-for', componentId] as const,
  search: (type: 'component' | 'device', q: string) => ['catalog', 'search', type, q] as const,
};

/** Zapytania wyłączone w trybie offline (paczki offline w etapie 8). */
function useOnline(): boolean {
  const { settings } = useSettings();
  return !settings.offline;
}

type ListFilters = { q: string; category: string; trust: '' | TrustRank };

export function useComponentList({ q, category, trust }: ListFilters, enabled: boolean) {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: catalogKeys.list('component', { q, category, trust }),
    queryFn: ({ pageParam }) =>
      api<Page<ComponentOut>>('/api/components', {
        query: { q, category, trust_rank: trust, limit: PAGE_SIZE, offset: pageParam },
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && online,
  });
}

export function useDeviceList(q: string, enabled: boolean) {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: catalogKeys.list('device', { q }),
    queryFn: ({ pageParam }) =>
      api<Page<DeviceOut>>('/api/devices', { query: { q, limit: PAGE_SIZE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && online,
  });
}

export function useInstructionList(q: string, enabled: boolean) {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: catalogKeys.list('instruction', { q }),
    queryFn: ({ pageParam }) =>
      api<Page<InstructionSummary>>('/api/instructions', { query: { q, limit: PAGE_SIZE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && online,
  });
}

/** Najwięcej stron przeglądanych przy zbieraniu kategorii (po 200 wpisów). */
const CATEGORY_MAX_PAGES = 10;

/**
 * Kategorie komponentów. Backend nie ma osobnego endpointu, więc zbieramy je z listy komponentów.
 */
export function useComponentCategories(enabled: boolean) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.categories,
    queryFn: async () => {
      const items: ComponentOut[] = [];
      let offset: number | undefined = 0;
      for (let i = 0; i < CATEGORY_MAX_PAGES && offset !== undefined; i++) {
        const page: Page<ComponentOut> = await api<Page<ComponentOut>>('/api/components', {
          query: { limit: 200, offset },
        });
        items.push(...page.items);
        offset = nextOffset(page);
      }
      return uniqueCategories(items);
    },
    enabled: enabled && online,
    staleTime: 5 * 60_000,
  });
}

export function useComponent(id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.component(id ?? 0),
    queryFn: () => api<ComponentDetail>(`/api/components/${id}`),
    enabled: id !== null && online,
  });
}

export function useDevice(id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.device(id ?? 0),
    queryFn: () => api<DeviceDetail>(`/api/devices/${id}`),
    enabled: id !== null && online,
  });
}

export function useInstruction(id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.instruction(id ?? 0),
    queryFn: () => api<InstructionOut>(`/api/instructions/${id}`),
    enabled: id !== null && online,
  });
}

/** Mam / brakuje dla wybranego użytkownika, z osobami i ogłoszeniami dla braków. */
export function useInstructionMissing(id: number | null) {
  const api = useApi();
  const online = useOnline();
  const { settings } = useSettings();
  return useQuery({
    queryKey: catalogKeys.missing(id ?? 0, settings.username),
    queryFn: () => api<MissingOut>(`/api/instructions/${id}/missing`),
    enabled: id !== null && online && !!settings.username,
  });
}

export function usePrices(type: 'component' | 'device', id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.prices(type, id ?? 0),
    queryFn: () => api<PriceInfo>(`/api/prices/${type}/${id}`),
    enabled: id !== null && online,
  });
}

/** Aktywne ogłoszenia z przedmiotem (oddam, sprzedam, wymienię; bez „szukam”). */
export function useItemListings(type: 'component' | 'device', id: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.listings(type, id ?? 0),
    queryFn: async () => {
      const page = await api<Page<ListingOut>>('/api/listings', {
        query: { [type === 'component' ? 'component_id' : 'device_id']: id, active: true, limit: 50 },
      });
      return page.items.filter((l) => l.type !== 'seek');
    },
    enabled: id !== null && online,
  });
}

export function useInstructionsForComponent(componentId: number | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: catalogKeys.instructionsFor(componentId ?? 0),
    queryFn: () =>
      api<Page<InstructionSummary>>('/api/instructions', { query: { component_id: componentId, limit: 20 } }),
    enabled: componentId !== null && online,
  });
}

/** Wyszukiwanie do formularzy (podobne wpisy, wybór komponentu). Pusty tekst nie pyta serwera. */
export function useComponentSearch(q: string, limit = 5) {
  const api = useApi();
  const online = useOnline();
  const term = q.trim();
  return useQuery({
    queryKey: [...catalogKeys.search('component', term), limit],
    queryFn: () => api<Page<ComponentOut>>('/api/components', { query: { q: term, limit } }),
    enabled: online && term.length >= 2,
    staleTime: 60_000,
  });
}

export function useDeviceSearch(q: string, limit = 5) {
  const api = useApi();
  const online = useOnline();
  const term = q.trim();
  return useQuery({
    queryKey: [...catalogKeys.search('device', term), limit],
    queryFn: () => api<Page<DeviceOut>>('/api/devices', { query: { q: term, limit } }),
    enabled: online && term.length >= 2,
    staleTime: 60_000,
  });
}

/** Głos zaufania „Potwierdzam”. Po głosie odświeża szczegóły i listy. */
export function useVote() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { item_type: 'component' | 'device'; item_id: number }) =>
      api<VoteResult>('/api/votes', { method: 'POST', json: body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
  });
}

/** Unieważnia cały katalog po zapisie (listy, szczegóły, kategorie) i zdjęcia zapisanego wpisu. */
export function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return async (images?: { type: 'component' | 'device' | 'instruction'; id: number }) => {
    if (images) await queryClient.invalidateQueries({ queryKey: ['images', images.type, images.id] });
    await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
  };
}
