/** Zapytania pracy lokalnej (TanStack Query). Klucze zaczynają się od `offline`. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import type { OfflineRepository } from './offlineDb';
import { getOfflineRepository, OFFLINE_SUPPORTED } from './storage';
import { syncPackage, type SyncFetcher } from './sync';
import type { PackageName } from './types';

export { OFFLINE_SUPPORTED };

export const offlineKeys = {
  all: ['offline'] as const,
  status: ['offline', 'status'] as const,
  images: (type: 'component' | 'device', id: number) => ['offline', 'images', type, id] as const,
};

/** Odczyt z pobranych paczek (dla zapytań katalogu w trybie offline). */
export async function readLocal<T>(read: (repo: OfflineRepository) => Promise<T>): Promise<T> {
  return read(await getOfflineRepository());
}

/** Stan obu paczek; na www zawsze „nie pobrano”. */
export function useOfflineStatus() {
  return useQuery({
    queryKey: offlineKeys.status,
    queryFn: () => readLocal((repo) => repo.status()),
    enabled: OFFLINE_SUPPORTED,
  });
}

/** Czy paczka potrzebna ekranowi jest pobrana (`undefined` w trakcie odczytu). */
export function usePackageReady(name: PackageName): boolean | undefined {
  const status = useOfflineStatus();
  if (!OFFLINE_SUPPORTED) return false;
  if (status.isError) return false;
  return status.data ? status.data[name] !== null : undefined;
}

/** Po zmianie paczek odświeżamy stan i dane katalogu czytane lokalnie. */
function useInvalidateLocal() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: offlineKeys.all });
    await queryClient.invalidateQueries({ queryKey: ['catalog'] });
  };
}

/** Pobranie albo aktualizacja paczki. Wynik: `true` = pobrano całość. */
export function useSyncPackage() {
  const api = useApi();
  const { settings } = useSettings();
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: async ({ name, withImages }: { name: PackageName; withImages?: boolean }) => {
      const serverUrl = settings.serverUrl;
      if (!serverUrl) throw new Error('Nie wybrano serwera.');
      // Paczka ze zdjęciami bywa duża: dłuższy limit czasu.
      const fetcher: SyncFetcher = (path, query) => api(path, { query, timeoutMs: withImages ? 300_000 : 120_000 });
      return syncPackage(await getOfflineRepository(), fetcher, { name, serverUrl, withImages });
    },
    onSettled: invalidate,
  });
}

export function useRemovePackage() {
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: (name: PackageName) => readLocal((repo) => repo.removePackage(name)),
    onSettled: invalidate,
  });
}

/** Zdjęcia z paczki; tylko w trybie offline (online zdjęcia idą z serwera). */
export function useLocalImages(type: 'component' | 'device', id: number | null | undefined) {
  const { settings } = useSettings();
  return useQuery({
    queryKey: offlineKeys.images(type, id ?? 0),
    queryFn: () => readLocal((repo) => repo.images(type, id!)),
    enabled: settings.offline && OFFLINE_SUPPORTED && id != null,
    staleTime: Infinity,
  });
}
