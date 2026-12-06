/**
 * Trwałe przechowywanie zdjęć w prywatnym katalogu aplikacji (bez uprawnień, znika przy odinstalowaniu).
 *
 *   <document>/identification_scans/<uuid>.jpg   skany AI (historia, etap 3)
 *   <document>/pending_uploads/<uuid>.jpg        zdjęcia czekające na wysłanie do /api/images
 *
 * Cache Android może wyczyścić w każdej chwili, więc zdjęcia po obróbce od razu trafiają tutaj.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import { MIN_FREE_DISK_BYTES } from './config';
import type { PhotoBucket } from './types';

export class StorageError extends Error {}

function bucketDir(bucket: PhotoBucket): Directory {
  const dir = new Directory(Paths.document, bucket);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function hasEnoughFreeSpace(): boolean {
  if (Platform.OS === 'web') return true;
  return Paths.availableDiskSpace >= MIN_FREE_DISK_BYTES;
}

/** Przenosi plik (np. wynik obróbki z cache) do katalogu `bucket`. Zwraca nowy URI i rozmiar. */
export function persistPhoto(tempUri: string, bucket: PhotoBucket): { uri: string; sizeBytes: number } {
  if (Platform.OS === 'web') return { uri: tempUri, sizeBytes: 0 };
  if (!hasEnoughFreeSpace()) {
    throw new StorageError('Za mało miejsca na telefonie, żeby zapisać zdjęcie.');
  }
  try {
    const source = new File(tempUri);
    const target = new File(bucketDir(bucket), `${randomUUID()}.jpg`);
    source.moveSync(target);
    return { uri: target.uri, sizeBytes: target.size };
  } catch (e) {
    throw new StorageError(`Nie udało się zapisać zdjęcia: ${String(e)}`);
  }
}

export function deletePhoto(uri: string): void {
  if (Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Brak pliku to nie błąd: cel (brak pliku) jest osiągnięty.
  }
}

/** Usuwa plik źródłowy z pickera, jeśli leży w cache aplikacji (nie dotykamy plików spoza aplikacji). */
export function deleteIfInCache(uri: string): void {
  if (Platform.OS === 'web') return;
  if (uri.startsWith(Paths.cache.uri)) deletePhoto(uri);
}

export function photoExists(uri: string): boolean {
  if (Platform.OS === 'web') return uri.length > 0;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/**
 * Usuwa z `bucket` pliki, których nie ma w `keepUris`.
 * Warstwa wywołująca (SQLite skanów, kolejka uploadu) podaje listę plików, które wciąż są potrzebne.
 */
export function cleanupOrphans(bucket: PhotoBucket, keepUris: Iterable<string>): number {
  if (Platform.OS === 'web') return 0;
  const keep = new Set(keepUris);
  let removed = 0;
  for (const entry of bucketDir(bucket).list()) {
    if (entry instanceof File && !keep.has(entry.uri)) {
      deletePhoto(entry.uri);
      removed += 1;
    }
  }
  return removed;
}
