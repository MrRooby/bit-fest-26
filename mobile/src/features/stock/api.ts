/** Zapytania i zmiany zapasu (react-query). Po każdej zmianie unieważniane są zapytania `stock`. */
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import type { Page } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import { findItemInPages, isSameKey, MAX_PAGE_SIZE, nextOffset, PAGE_SIZE, patchItemInPages, pickedFromComponent, pickedFromDevice, stockKeys } from './logic';
import type {
  BuildableInstruction,
  CatalogComponent,
  CatalogDevice,
  DeviceDetail,
  Fault,
  FaultCreate,
  InventoryFilters,
  InventoryItem,
  InventoryItemCreate,
  InventoryItemPatch,
  ItemKind,
  MissingReport,
  PickedItem,
} from './types';

type InventoryPages = InfiniteData<Page<InventoryItem>, number>;

function useStockContext() {
  const api = useApi();
  const { settings } = useSettings();
  return { api, user: settings.username, online: !settings.offline };
}

/** Mój zapas (także pozycje prywatne), stronami z opcjonalnymi filtrami. */
export function useInventory(filters?: InventoryFilters) {
  const { api, user, online } = useStockContext();
  const kind = filters?.kind || undefined;
  const group = filters?.group?.trim() || undefined;
  const category = filters?.category?.trim() || undefined;
  const q = filters?.q?.trim() || undefined;
  return useInfiniteQuery({
    queryKey: stockKeys.inventory(user, filters),
    queryFn: ({ pageParam }) =>
      api<Page<InventoryItem>>('/api/inventory', {
        query: { kind, group, category, q, limit: PAGE_SIZE, offset: pageParam },
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => nextOffset(last),
    enabled: online,
  });
}

/**
 * Jedna pozycja zapasu. Backend nie ma `GET /api/inventory/{id}`, więc szukamy na liście
 * (strony po 200); do czasu odpowiedzi pokazujemy pozycję z pobranej już listy.
 */
export function useInventoryItem(id: number) {
  const { api, user, online } = useStockContext();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: stockKeys.item(user, id),
    queryFn: async () => {
      let offset = 0;
      for (;;) {
        const page = await api<Page<InventoryItem>>('/api/inventory', { query: { limit: MAX_PAGE_SIZE, offset } });
        const found = page.items.find((item) => item.id === id);
        if (found) return found;
        const next = nextOffset(page);
        if (next === undefined) throw new ApiError(404, 'Nie znaleziono pozycji asortymentu.');
        offset = next;
      }
    },
    placeholderData: () =>
      findItemInPages(queryClient.getQueryData<InventoryPages>(stockKeys.inventory(user))?.pages, id),
    enabled: online && Number.isFinite(id),
    retry: false,
  });
}

/** Instrukcje, do których mam choć jeden komponent, malejąco po udziale posiadanych. */
export function useBuildable() {
  const { api, user, online } = useStockContext();
  return useInfiniteQuery({
    queryKey: stockKeys.buildable(user),
    queryFn: ({ pageParam }) =>
      api<Page<BuildableInstruction>>('/api/inventory/buildable', { query: { limit: PAGE_SIZE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last) => nextOffset(last),
    enabled: online,
  });
}

/** Brakujące komponenty instrukcji i kto może je mieć. */
export function useMissing(instructionId: number) {
  const { api, user, online } = useStockContext();
  return useQuery({
    queryKey: stockKeys.missing(user, instructionId),
    queryFn: () => api<MissingReport>(`/api/instructions/${instructionId}/missing`),
    enabled: online && Number.isFinite(instructionId),
  });
}

/** Wyszukiwanie w katalogu dla wybieraka (komponenty albo urządzenia) jako lista do wyboru. */
export function useCatalogSearch(kind: ItemKind, query: string, enabled = true) {
  const { api, online } = useStockContext();
  return useQuery({
    queryKey: stockKeys.picker(kind, query),
    queryFn: async (): Promise<Page<PickedItem>> => {
      const options = { query: { q: query, limit: 20 } };
      if (kind === 'component') {
        const page = await api<Page<CatalogComponent>>('/api/components', options);
        return { ...page, items: page.items.map(pickedFromComponent) };
      }
      const page = await api<Page<CatalogDevice>>('/api/devices', options);
      return { ...page, items: page.items.map(pickedFromDevice) };
    },
    enabled: online && enabled,
    staleTime: 60_000,
  });
}

/** Szczegóły urządzenia z zapasu: jego komponenty do wskazania w usterce. */
export function useDeviceDetail(deviceId: number | null | undefined) {
  const { api, online } = useStockContext();
  return useQuery({
    queryKey: stockKeys.device(deviceId ?? 0),
    queryFn: () => api<DeviceDetail>(`/api/devices/${deviceId}`),
    enabled: online && deviceId != null,
    staleTime: 5 * 60_000,
  });
}

/** Nazwy komponentów wskazanych w usterkach (oznaczenie i nazwa po id). */
export function useComponentNames(ids: number[]) {
  const { api, online } = useStockContext();
  const unique = [...new Set(ids)];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: stockKeys.component(id),
      queryFn: () => api<CatalogComponent>(`/api/components/${id}`),
      enabled: online,
      staleTime: 5 * 60_000,
    })),
  });
  const names = new Map<number, string>();
  results.forEach((result, index) => {
    if (result.data) names.set(unique[index], `${result.data.part_number} · ${result.data.name}`);
  });
  return names;
}

/** Unieważnia wszystkie zapytania zapasu. */
export function useInvalidateStock() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: stockKeys.all });
}

export function useCreateItem() {
  const { api } = useStockContext();
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: (body: InventoryItemCreate) => api<InventoryItem>('/api/inventory', { method: 'POST', json: body }),
    onSettled: invalidate,
  });
}

/** Zmiana ilości lub widoczności. Lista zmienia się od razu, a przy błędzie wraca do stanu sprzed zmiany. */
export function useUpdateItem() {
  const { api, user } = useStockContext();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: InventoryItemPatch }) =>
      api<InventoryItem>(`/api/inventory/${id}`, { method: 'PATCH', json: patch }),
    onMutate: async ({ id, patch }) => {
      const listKey = stockKeys.inventory(user);
      const itemKey = stockKeys.item(user, id);
      await queryClient.cancelQueries({ queryKey: listKey });
      await queryClient.cancelQueries({ queryKey: itemKey });
      const list = queryClient.getQueryData<InventoryPages>(listKey);
      const item = queryClient.getQueryData<InventoryItem>(itemKey);
      if (list) queryClient.setQueryData<InventoryPages>(listKey, { ...list, pages: patchItemInPages(list.pages, id, patch) });
      if (item) queryClient.setQueryData<InventoryItem>(itemKey, { ...item, ...patch });
      return { list, item, listKey, itemKey };
    },
    onError: (_error, _vars, context) => {
      if (!context) return;
      if (context.list) queryClient.setQueryData(context.listKey, context.list);
      if (context.item) queryClient.setQueryData(context.itemKey, context.item);
    },
    onSettled: invalidate,
  });
}

/**
 * Usunięcie pozycji (usterki usuwa backend). Odświeża wszystko poza samą pozycją,
 * żeby zamykany ekran nie pobierał jej ponownie (dostałby 404).
 */
export function useDeleteItem() {
  const { api, user } = useStockContext();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/inventory/${id}`, { method: 'DELETE' }),
    onSettled: (_data, _error, id) => {
      const itemKey = stockKeys.item(user, id);
      return queryClient.invalidateQueries({
        queryKey: stockKeys.all,
        predicate: (query) => !isSameKey(query.queryKey, itemKey),
      });
    },
  });
}

export function useAddFault(itemId: number) {
  const { api } = useStockContext();
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: (body: FaultCreate) =>
      api<Fault>(`/api/inventory/${itemId}/faults`, { method: 'POST', json: body }),
    onSettled: invalidate,
  });
}

export function useDeleteFault() {
  const { api } = useStockContext();
  const invalidate = useInvalidateStock();
  return useMutation({
    mutationFn: (faultId: number) => api<void>(`/api/faults/${faultId}`, { method: 'DELETE' }),
    onSettled: invalidate,
  });
}
