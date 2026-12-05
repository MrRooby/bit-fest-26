/**
 * Czysta logika szerokiego układu (kokpit z widoku „Komputer” w frontend/):
 * progi szerokości, wymiary kolumn, stan telemetrii i opis ogłoszeń w panelu bocznym.
 */
import { LISTING_TYPE_LABELS, listingPriceLabel } from '@/features/market/logic';
import type { Listing, ListingType } from '@/features/market/types';

/** Od tej szerokości okna (dp / px) układ jest szeroki. */
export const WIDE_MIN_WIDTH = 1024;

/** Maksymalna szerokość treści ekranu w szerokim układzie. */
export const CONTENT_MAX_WIDTH = 760;

/** Liczba najnowszych aktywnych ogłoszeń w panelu bocznym. */
export const SIDE_LISTINGS_LIMIT = 4;

/** Odświeżanie telemetrii (tylko online). */
export const DESK_POLL_MS = 60_000;

export type DeskLayout = {
  /** Lewy pasek z zakładkami. */
  navWidth: number;
  /** Prawy panel boczny (jak `clamp(325px, 24vw, 375px)` w kokpicie, trochę węższy). */
  panelWidth: number;
  contentMaxWidth: number;
};

export function isWideLayout(width: number): boolean {
  return width >= WIDE_MIN_WIDTH;
}

/** Wymiary kolumn dla szerokości okna albo `null` dla układu telefonu. */
export function deskLayout(width: number): DeskLayout | null {
  if (!isWideLayout(width)) return null;
  return {
    navWidth: width >= 1280 ? 210 : 176,
    panelWidth: Math.min(360, Math.max(300, Math.round(width * 0.24))),
    contentMaxWidth: CONTENT_MAX_WIDTH,
  };
}

export type DeskTone = 'ok' | 'warn' | 'normal';

export type DeskStatus = { label: string; tone: DeskTone };

/** Stan połączenia w panelu: tryb offline, błąd serwera, połączono albo łączenie. */
export function deskStatus(state: { offline: boolean; isError: boolean; isSuccess: boolean }): DeskStatus {
  if (state.offline) return { label: '◆ Tryb offline', tone: 'warn' };
  if (state.isError) return { label: '▲ Brak połączenia', tone: 'warn' };
  if (state.isSuccess) return { label: '■ Serwer online', tone: 'ok' };
  return { label: '○ Łączenie…', tone: 'normal' };
}

/** Wartość kafelka KPI: liczba albo „—”, gdy jej nie ma (offline, błąd, ładowanie). */
export function kpiText(total: number | null | undefined): string {
  return typeof total === 'number' && Number.isFinite(total) ? String(total) : '—';
}

const TYPE_GLYPHS: Record<ListingType, string> = {
  give: '■',
  seek: '◆',
  trade: '▲',
  sell: '■',
};

/** Kolor nagłówka ogłoszenia jak `.side-alert.ok` / `.warn` w kokpicie. */
export function listingTone(type: ListingType): DeskTone {
  if (type === 'give') return 'ok';
  if (type === 'seek') return 'warn';
  return 'normal';
}

/** Nagłówek ogłoszenia w panelu, np. `■ sprzedam · 450 zł`. */
export function listingHead(listing: Pick<Listing, 'type' | 'price' | 'sold_price'>): string {
  return `${TYPE_GLYPHS[listing.type]} ${LISTING_TYPE_LABELS[listing.type]} · ${listingPriceLabel(listing)}`;
}
