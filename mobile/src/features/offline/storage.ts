/**
 * Połączenie z bazą pobranych paczek (`offline.db`, expo-sqlite). Na www pobieranie
 * jest wyłączone: wersja www to storage.web.ts, bez expo-sqlite.
 */
import { Platform } from 'react-native';

import { createOfflineRepository, migrate, type OfflineRepository } from './offlineDb';

export const OFFLINE_SUPPORTED = Platform.OS !== 'web';

let repoPromise: Promise<OfflineRepository> | null = null;

/** Jedno połączenie na całą aplikację. */
export function getOfflineRepository(): Promise<OfflineRepository> {
  if (!OFFLINE_SUPPORTED) return Promise.reject(new Error('Pobieranie danych jest dostępne w aplikacji na telefon.'));
  if (!repoPromise) {
    repoPromise = (async () => {
      // Import leniwy, jak w module identyfikacji.
      const SQLite = await import('expo-sqlite');
      const db = await SQLite.openDatabaseAsync('offline.db');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await migrate(db);
      return createOfflineRepository(db);
    })();
    repoPromise.catch(() => {
      repoPromise = null;
    });
  }
  return repoPromise;
}
