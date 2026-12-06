/**
 * Rozgrzewka zdjęć po starcie: dla pierwszych stron list (urządzenia, komponenty, ogłoszenia,
 * instrukcje) pobiera listy zdjęć do cache zapytań i same pliki do cache `expo-image`.
 * Ekrany biorą potem wszystko z cache, więc miniatury pojawiają się od razu.
 * Działa raz na serwer, w tle; błędy są pomijane (ekrany i tak pobiorą zdjęcia same).
 */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect } from 'react';

import { useSettings } from '@/settings/SettingsProvider';
import { REMOTE_IMAGE_CACHE } from '@/ui/RemoteImage';

import { imageUri, itemImagesQuery, type ImageItemType, type ImageMeta } from './images';
import type { Page } from './types';
import { useApi } from './useApi';

type Api = ReturnType<typeof useApi>;
type Ref = { type: ImageItemType; id: number };
type ListingRow = { id: number; item: { item_type: 'component' | 'device'; id: number } | null };

/** Ile rekordów każdej listy rozgrzać i ile zapytań naraz. */
const LIST_LIMIT = 50;
const CONCURRENCY = 6;

async function ids(api: Api, path: string, query: Record<string, string | number | boolean>): Promise<number[]> {
  const page = await api<Page<{ id: number }>>(path, { query: { limit: LIST_LIMIT, ...query } }).catch(() => null);
  return page?.items.map((i) => i.id) ?? [];
}

/** Uruchamia `task` dla każdego elementu, najwyżej `CONCURRENCY` naraz. */
async function pool<T>(items: readonly T[], task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]).catch(() => {});
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
}

export async function warmUpImages(api: Api, client: QueryClient, serverUrl: string): Promise<void> {
  const fetchImages = (ref: Ref) => client.fetchQuery(itemImagesQuery(api, ref.type, ref.id));

  const [devices, components, instructions, listings] = await Promise.all([
    ids(api, '/api/devices', {}),
    ids(api, '/api/components', {}),
    ids(api, '/api/instructions', {}),
    api<Page<ListingRow>>('/api/listings', { query: { limit: LIST_LIMIT, active: true } }).catch(() => null),
  ]);

  const refs: Ref[] = [
    ...devices.map((id) => ({ type: 'device' as const, id })),
    ...components.map((id) => ({ type: 'component' as const, id })),
    ...instructions.map((id) => ({ type: 'instruction' as const, id })),
    ...(listings?.items ?? []).map((l) => ({ type: 'listing' as const, id: l.id })),
  ];

  const found: ImageMeta[] = [];
  await pool(refs, async (ref) => {
    found.push(...(await fetchImages(ref)).items);
  });

  // Ogłoszenie bez własnych zdjęć pokazuje zdjęcie przedmiotu z katalogu (jak karta ogłoszenia).
  const fallbacks = (listings?.items ?? []).filter(
    (l) => l.item && !client.getQueryData<Page<ImageMeta>>(['images', 'listing', l.id])?.items.length,
  );
  await pool(fallbacks, async (l) => {
    found.push(...(await fetchImages({ type: l.item!.item_type, id: l.item!.id })).items);
  });

  const urls = [...new Set(found.map((img) => imageUri(serverUrl, img)).filter((u): u is string => !!u))];
  if (urls.length) await Image.prefetch(urls, REMOTE_IMAGE_CACHE).catch(() => false);
}

/** Rozgrzewa zdjęcia raz po wybraniu serwera (nie w trybie offline). */
export function useImageWarmup(): void {
  const api = useApi();
  const client = useQueryClient();
  const { settings, loaded } = useSettings();
  const { serverUrl, offline } = settings;

  useEffect(() => {
    if (!loaded || offline || !serverUrl) return;
    void warmUpImages(api, client, serverUrl).catch(() => {});
    // Tylko przy zmianie serwera lub trybu; zmiana nicka nie zmienia zdjęć.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, offline, serverUrl, client]);
}
