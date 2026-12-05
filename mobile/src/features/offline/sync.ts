/** Pobranie albo aktualizacja paczki z serwera (bez React, testowane w Jest). */
import { syncSince } from './logic';
import type { OfflineRepository } from './offlineDb';
import type { CatalogSync, InstructionsSync, PackageName } from './types';

/** Zapytanie GET do serwera (np. `useApi()`), z parametrami. */
export type SyncFetcher = <T>(path: string, query: Record<string, string | boolean | null>) => Promise<T>;

export type SyncOptions = {
  name: PackageName;
  serverUrl: string;
  /** Tylko katalog: zdjęcia komponentów i urządzeń. */
  withImages?: boolean;
  now?: number;
};

/** Zwraca `true`, gdy pobrano całość, `false` przy aktualizacji przyrostowej. */
export async function syncPackage(
  repo: OfflineRepository,
  fetcher: SyncFetcher,
  { name, serverUrl, withImages = false, now = Date.now() }: SyncOptions,
): Promise<boolean> {
  const images = name === 'catalog' && withImages;
  const since = syncSince(await repo.getPackage(name), serverUrl, images);
  const options = { serverUrl, syncedAt: now };
  if (name === 'catalog') {
    const payload = await fetcher<CatalogSync>('/api/sync/catalog', { since, images });
    // Serwer z `since` zwraca też `since`; bez niego `null` — zgodnie z tym zapis zastępuje całość.
    await repo.applyCatalog({ ...payload, since }, options);
  } else {
    const payload = await fetcher<InstructionsSync>('/api/sync/instructions', { since });
    await repo.applyInstructions({ ...payload, since }, options);
  }
  return since === null;
}
