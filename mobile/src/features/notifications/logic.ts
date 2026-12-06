/** Czyste funkcje Powiadomień (bez komponentów i ikon, testowane w Jest). */
import type { Page } from '@/api/types';
import { parseApiDate } from '@/features/community/logic';

export type NotificationType = 'message' | 'price' | 'listing';

/** Pozycja z `GET /api/notifications` (docs/backend/endpoints.md, moduł notifications). */
export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  created_at: string;
  listing_id: number | null;
  /** Nick rozmówcy, tylko gdy jestem wystawiającym (parametr `with` czatu). */
  with_username: string | null;
  item_type: 'component' | 'device' | null;
  item_id: number | null;
  count: number;
};

export type NotificationPage = Page<AppNotification> & {
  since: string;
  /** Czas bazy w chwili zapytania: do niego zapamiętujemy obejrzenie. */
  now: string;
};

/** Zapamiętane obejrzenie: `seenAt` liczy „nowe”, `previousAt` wyróżnia karty na ekranie. */
export type SeenState = { seenAt: string; previousAt: string | null };

export const POLL_MS = 60_000;
/** Największy `limit` przyjmowany przez backend. */
export const MAX_PAGE = 200;

/** Klucz obejrzenia per serwer i nick. */
export function seenKey(serverUrl: string | null, username: string | null): string | null {
  return serverUrl && username ? `${serverUrl}|${username}` : null;
}

function time(value: string): number {
  return parseApiDate(value).getTime();
}

/** Powiadomienie nowsze od znacznika; bez znacznika (pierwsze uruchomienie) wszystko jest nowe. */
export function isNewer(createdAt: string, marker: string | null | undefined): boolean {
  if (!marker) return true;
  const a = time(createdAt);
  const b = time(marker);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return a > b;
}

export function countNew(items: readonly AppNotification[], marker: string | null | undefined): number {
  return items.reduce((n, item) => (isNewer(item.created_at, marker) ? n + 1 : n), 0);
}

/** Tekst znaczka na dzwonku albo `null`, gdy nie ma nowych. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? '99+' : String(count);
}

/** Zapisać obejrzenie, gdy go jeszcze nie ma albo są nowe powiadomienia (i nie zapisano już `now`). */
export function shouldMarkSeen(
  items: readonly AppNotification[],
  seen: SeenState | null,
  now: string,
): boolean {
  if (seen?.seenAt === now) return false;
  return !seen || countNew(items, seen.seenAt) > 0;
}

export function nextSeen(seen: SeenState | null, now: string): SeenState {
  return { seenAt: now, previousAt: seen?.seenAt ?? null };
}

/** Znacznik wyróżniania kart: przed zapisem obejrzenia `seenAt`, po zapisie poprzedni. */
export function highlightMarker(
  items: readonly AppNotification[],
  seen: SeenState | null,
  now: string,
): string | null {
  if (!seen) return null;
  return shouldMarkSeen(items, seen, now) ? seen.seenAt : seen.previousAt;
}

export type NotificationRoute =
  | { pathname: '/chat/[listingId]'; params: { listingId: string; with?: string } }
  | { pathname: '/listing/[id]'; params: { id: string } }
  | { pathname: '/component/[id]'; params: { id: string } }
  | { pathname: '/device/[id]'; params: { id: string } };

/** Cel nawigacji: czat (z `with`, gdy jestem wystawiającym), ogłoszenie albo przedmiot w katalogu. */
export function notificationRoute(n: AppNotification): NotificationRoute | null {
  if (n.type === 'message' && n.listing_id != null) {
    const listingId = String(n.listing_id);
    return {
      pathname: '/chat/[listingId]',
      params: n.with_username ? { listingId, with: n.with_username } : { listingId },
    };
  }
  if (n.type === 'listing' && n.listing_id != null) {
    return { pathname: '/listing/[id]', params: { id: String(n.listing_id) } };
  }
  if (n.item_id != null && n.item_type === 'component') {
    return { pathname: '/component/[id]', params: { id: String(n.item_id) } };
  }
  if (n.item_id != null && n.item_type === 'device') {
    return { pathname: '/device/[id]', params: { id: String(n.item_id) } };
  }
  return null;
}

function isSeenState(value: unknown): value is SeenState {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.seenAt === 'string' && (v.previousAt === null || typeof v.previousAt === 'string');
}

/** Odczyt zapisu obejrzeń odporny na uszkodzone dane. */
export function parseSeenStore(raw: string | null): Record<string, SeenState> {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
  const out: Record<string, SeenState> = {};
  for (const [key, value] of Object.entries(data)) if (isSeenState(value)) out[key] = value;
  return out;
}
