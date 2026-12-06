/** Zapytania katalogu (TanStack Query). Klucze zaczynają się od `catalog`. */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Page } from '@/api/types';
import { ApiError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';
import type { TrustRank } from '@/ui/trust';

import { OFFLINE_SUPPORTED, readLocal } from '@/features/offline/api';

import { buildCategoryTree, matchesCategoryFilter, nextOffset, PAGE_SIZE, uniqueCategories } from './logic';
import type {
  CatalogCategories,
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
  catalogCategories: ['catalog', 'categories', 'tree'] as const,
  component: (id: number) => ['catalog', 'component', id] as const,
  device: (id: number) => ['catalog', 'device', id] as const,
  instruction: (id: number) => ['catalog', 'instruction', id] as const,
  missing: (id: number, user: string | null) => ['catalog', 'instruction', id, 'missing', user] as const,
  prices: (type: 'component' | 'device', id: number) => ['catalog', 'prices', type, id] as const,
  listings: (type: 'component' | 'device', id: number) => ['catalog', 'listings', type, id] as const,
  instructionsFor: (componentId: number) => ['catalog', 'instructions-for', componentId] as const,
  search: (type: 'component' | 'device', q: string) => ['catalog', 'search', type, q] as const,
};

/** Zapytania tylko do serwera: wyłączone w trybie offline. */
function useOnline(): boolean {
  const { settings } = useSettings();
  return !settings.offline;
}

/**
 * Źródło odczytu katalogu: serwer albo (w trybie offline) pobrane paczki w SQLite.
 * Klucze lokalnych zapytań dostają na końcu `local`, żeby nie mieszać ich z danymi serwera.
 */
function useSource() {
  const { settings } = useSettings();
  const local = settings.offline;
  return {
    local,
    enabled: !local || OFFLINE_SUPPORTED,
    key: <K extends readonly unknown[]>(key: K) => (local ? ([...key, 'local'] as const) : key),
  };
}

/** Brak rekordu w pobranej paczce traktujemy jak 404 serwera. */
function found<T>(value: T | null): T {
  if (value === null) throw new ApiError(404, 'Nie ma tego wpisu w pobranych danych.');
  return value;
}

export type ListFilters = { q: string; group?: string; category?: string; trust?: '' | TrustRank };

export function useComponentList({ q, group = '', category = '', trust = '' }: ListFilters, enabled: boolean) {
  const api = useApi();
  const source = useSource();
  return useInfiniteQuery({
    queryKey: source.key(catalogKeys.list('component', { q, group, category, trust })),
    queryFn: async ({ pageParam }) => {
      if (!source.local) {
        return api<Page<ComponentOut>>('/api/components', {
          query: { q, group, category, trust_rank: trust, limit: PAGE_SIZE, offset: pageParam },
        });
      }
      if (!group || category) {
        return readLocal((repo) => repo.listComponents({ q, category, trust, limit: PAGE_SIZE, offset: pageParam }));
      }
      const all = await readLocal((repo) => repo.listComponents({ q, category: '', trust, limit: 1000, offset: 0 }));
      const filtered = all.items.filter((item) => matchesCategoryFilter('component', item.category, group, category));
      return {
        items: filtered.slice(pageParam, pageParam + PAGE_SIZE),
        total: filtered.length,
        limit: PAGE_SIZE,
        offset: pageParam,
      };
    },
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && source.enabled,
  });
}

export function useDeviceList({ q, group = '', category = '', trust = '' }: ListFilters, enabled: boolean) {
  const api = useApi();
  const source = useSource();
  return useInfiniteQuery({
    queryKey: source.key(catalogKeys.list('device', { q, group, category, trust })),
    queryFn: async ({ pageParam }) => {
      if (!source.local) {
        return api<Page<DeviceOut>>('/api/devices', {
          query: { q, group, category, limit: PAGE_SIZE, offset: pageParam },
        });
      }
      if (!group && !category) {
        return readLocal((repo) => repo.listDevices({ q, limit: PAGE_SIZE, offset: pageParam }));
      }
      const all = await readLocal((repo) => repo.listDevices({ q, limit: 1000, offset: 0 }));
      const filtered = all.items.filter((item) => matchesCategoryFilter('device', item.category, group, category));
      return {
        items: filtered.slice(pageParam, pageParam + PAGE_SIZE),
        total: filtered.length,
        limit: PAGE_SIZE,
        offset: pageParam,
      };
    },
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && source.enabled,
  });
}

export function useInstructionList(q: string, enabled: boolean) {
  const api = useApi();
  const source = useSource();
  return useInfiniteQuery({
    queryKey: source.key(catalogKeys.list('instruction', { q })),
    queryFn: ({ pageParam }) =>
      source.local
        ? readLocal((repo) => repo.listInstructions({ q, limit: PAGE_SIZE, offset: pageParam }))
        : api<Page<InstructionSummary>>('/api/instructions', { query: { q, limit: PAGE_SIZE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && source.enabled,
  });
}

/** Dwupoziomowe drzewo kategorii (`GET /api/catalog/categories`), z fallbackiem offline z lokalnej bazy. */
export function useCatalogCategories(enabled = true) {
  const api = useApi();
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.catalogCategories),
    queryFn: async (): Promise<CatalogCategories> => {
      if (!source.local) return api<CatalogCategories>('/api/catalog/categories');
      const [compCats, devPage] = await Promise.all([
        readLocal((repo) => repo.componentCategories()),
        readLocal((repo) => repo.listDevices({ limit: 1000, offset: 0 })),
      ]);
      return {
        devices: buildCategoryTree(
          'device',
          devPage.items.map((d) => d.category),
        ),
        components: buildCategoryTree('component', compCats),
      };
    },
    enabled: enabled && source.enabled,
    staleTime: 5 * 60_000,
  });
}

/** Kategorie komponentów do filtra (`GET /api/components/categories`), alfabetycznie po polsku. */
export function useComponentCategories(enabled: boolean) {
  const api = useApi();
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.categories),
    queryFn: async () => {
      const categories = source.local
        ? await readLocal((repo) => repo.componentCategories())
        : await api<string[]>('/api/components/categories');
      return uniqueCategories(categories.map((category) => ({ category })));
    },
    enabled: enabled && source.enabled,
    staleTime: 5 * 60_000,
  });
}

export function useComponent(id: number | null) {
  const api = useApi();
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.component(id ?? 0)),
    queryFn: async () =>
      source.local
        ? found(await readLocal((repo) => repo.getComponent(id!)))
        : api<ComponentDetail>(`/api/components/${id}`),
    enabled: id !== null && source.enabled,
  });
}

export function useDevice(id: number | null) {
  const api = useApi();
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.device(id ?? 0)),
    queryFn: async () =>
      source.local ? found(await readLocal((repo) => repo.getDevice(id!))) : api<DeviceDetail>(`/api/devices/${id}`),
    enabled: id !== null && source.enabled,
  });
}

export function useInstruction(id: number | null) {
  const api = useApi();
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.instruction(id ?? 0)),
    queryFn: async () =>
      source.local
        ? found(await readLocal((repo) => repo.getInstruction(id!)))
        : api<InstructionOut>(`/api/instructions/${id}`),
    enabled: id !== null && source.enabled,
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
  const source = useSource();
  return useQuery({
    queryKey: source.key(catalogKeys.instructionsFor(componentId ?? 0)),
    queryFn: () =>
      source.local
        ? readLocal((repo) => repo.listInstructions({ componentId, limit: 20, offset: 0 }))
        : api<Page<InstructionSummary>>('/api/instructions', { query: { component_id: componentId, limit: 20 } }),
    enabled: componentId !== null && source.enabled,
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
