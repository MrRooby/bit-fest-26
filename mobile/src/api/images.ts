/** Zdjęcia rekordów z backendu (`/api/images`). Plik pod `ImageMeta.url` (np. `/api/images/51?v=1733400000`). */
import { useQuery } from '@tanstack/react-query';

import { useSettings } from '@/settings/SettingsProvider';

import type { Page } from './types';
import { useApi } from './useApi';

export type ImageItemType = 'component' | 'device' | 'listing' | 'instruction' | 'user';

export type ImageMeta = {
  id: number;
  item_type: ImageItemType;
  item_id: number;
  mime_type: string;
  size_bytes: number;
  author: string | null;
  license: string | null;
  source_url: string | null;
  uploaded_by: string;
  created_at: string;
  url: string;
};

/** Pełny adres pliku zdjęcia na wybranym serwerze. */
export function imageUri(serverUrl: string | null, image: Pick<ImageMeta, 'id'> & { url?: string }): string | null {
  if (!serverUrl) return null;
  return `${serverUrl}${image.url ?? `/api/images/${image.id}`}`;
}

type Api = ReturnType<typeof useApi>;

/**
 * Zapytanie o listę zdjęć rekordu, wspólne dla ekranów i rozgrzewki (`useImageWarmup`).
 * Długie `gcTime`, żeby wpisy pobrane zawczasu nie znikały z pamięci, zanim ekran ich użyje.
 */
export function itemImagesQuery(api: Api, itemType: ImageItemType, itemId: number) {
  return {
    queryKey: ['images', itemType, itemId] as const,
    queryFn: () => api<Page<ImageMeta>>('/api/images', { query: { item_type: itemType, item_id: itemId, limit: 20 } }),
    staleTime: 5 * 60_000,
    gcTime: 60 * 60_000,
  };
}

/** Zdjęcia rekordu, od najstarszego. */
export function useItemImages(itemType: ImageItemType, itemId: number | null | undefined) {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    ...itemImagesQuery(api, itemType, itemId ?? 0),
    enabled: itemId != null && !settings.offline,
  });
}
