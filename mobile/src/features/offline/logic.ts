/** Czyste funkcje pracy lokalnej (bez React Native, testowane w Jest). */
import type { TrustRank } from '@/ui/trust';

import { pluralPl } from '@/features/catalog/logic';
import type { DocLink } from '@/features/catalog/types';

import type { PackageState } from './types';

/**
 * `since` do następnej synchronizacji: zapisany `cursor` albo `null` (pobranie całości),
 * gdy paczki nie ma, pochodzi z innego serwera albo zmieniła się opcja zdjęć
 * (przyrost nie dosłałby zdjęć sprzed zmiany).
 */
export function syncSince(state: PackageState | null, serverUrl: string, withImages: boolean): string | null {
  if (!state || state.serverUrl !== serverUrl || state.withImages !== withImages) return null;
  return state.cursor;
}

/** Minimalne punkty zaufania rang (backend `core/trust.py`). */
export const TRUST_MIN_POINTS: Record<TrustRank, number> = {
  new: 0,
  confirmed: 10,
  trusted: 50,
  verified: 100,
};

/** Wzorzec `LIKE ... ESCAPE '\'` szukający tekstu w środku (jak `contains` w backendzie). */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Linki dokumentacji jak w backendzie (`_doc_links`): producent, potem AllDatasheet. */
export function docLinks(manufacturer: string | null, alldatasheet?: string | null): DocLink[] {
  const docs: DocLink[] = [];
  if (manufacturer?.trim()) docs.push({ source: 'manufacturer', url: manufacturer });
  if (alldatasheet?.trim()) docs.push({ source: 'alldatasheet', url: alldatasheet });
  return docs;
}

/** `data:` URI zdjęcia z paczki. */
export function dataUri(mimeType: string, base64: string): string {
  return `data:${mimeType};base64,${base64}`;
}

/** Rozmiar po polsku: `850 B`, `122 KB`, `1,3 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Data synchronizacji w czasie telefonu: `5.12.2026 21:31`. */
export function formatSyncDate(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function count(n: number, one: string, few: string, many: string): string {
  return `${n} ${pluralPl(n, one, few, many)}`;
}

/** Liczby rekordów paczki do pokazania, np. „217 komponentów · 50 urządzeń”. */
export function countsLabel(state: Pick<PackageState, 'name' | 'counts' | 'withImages'>): string {
  const c = (key: string) => state.counts[key] ?? 0;
  if (state.name === 'instructions') {
    return count(c('instructions'), 'instrukcja', 'instrukcje', 'instrukcji');
  }
  const parts = [
    count(c('components'), 'komponent', 'komponenty', 'komponentów'),
    count(c('devices'), 'urządzenie', 'urządzenia', 'urządzeń'),
    count(c('device_components'), 'powiązanie', 'powiązania', 'powiązań'),
  ];
  if (state.withImages) parts.push(count(c('images'), 'zdjęcie', 'zdjęcia', 'zdjęć'));
  return parts.join(' · ');
}
