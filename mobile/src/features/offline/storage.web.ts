/**
 * Wersja www: bez expo-sqlite (w przeglądarce wymaga pliku wasm i nagłówków COOP/COEP).
 * Pobieranie paczek jest dostępne tylko w aplikacji na telefon.
 */
import type { OfflineRepository } from './offlineDb';

export const OFFLINE_SUPPORTED = false;

export function getOfflineRepository(): Promise<OfflineRepository> {
  return Promise.reject(new Error('Pobieranie danych jest dostępne w aplikacji na telefon.'));
}
