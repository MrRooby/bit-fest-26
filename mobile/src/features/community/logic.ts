/** Czyste funkcje Społeczności (bez komponentów i ikon, testowane w Jest). */
import { ApiError, describeError } from '@/api/client';

import type { Conversation, ListingRef, Message, ThreadSort } from './api';

/** Największy `limit` przyjmowany przez backend (`page_max_limit`). */
export const MAX_PAGE = 200;
export const MESSAGE_MAX = 5_000;
export const POST_MAX = 10_000;
export const TITLE_MAX = 255;
/** Limity tagów wątku (jak na backendzie). */
export const TAG_MAX = 32;
export const TAGS_MAX = 5;

export const THREAD_SORTS: readonly { value: ThreadSort; label: string }[] = [
  { value: 'active', label: 'Aktywne' },
  { value: 'newest', label: 'Najnowsze' },
  { value: 'popular', label: 'Najwięcej odpowiedzi' },
  { value: 'unanswered', label: 'Bez odpowiedzi' },
];

/** Offset ostatniego okna `limit` wiadomości (backend zwraca od najstarszej). */
export function latestWindowOffset(total: number, limit: number): number {
  return Math.max(0, total - limit);
}

/**
 * Data z backendu. Kolumny DATETIME nie mają strefy, a baza zapisuje UTC,
 * więc tekst bez strefy traktujemy jako UTC.
 */
export function parseApiDate(value: string): Date {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value}Z`);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** „14:05” dziś, „3.12 14:05” w tym roku, „3.12.2025 14:05” wcześniej. */
export function formatWhen(value: string, now: Date = new Date()): string {
  const d = parseApiDate(value);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) return time;
  const date = `${d.getDate()}.${pad(d.getMonth() + 1)}`;
  return d.getFullYear() === now.getFullYear() ? `${date} ${time}` : `${date}.${d.getFullYear()} ${time}`;
}

/** Inicjał nicka do kwadratowego awatara. */
export function initial(username: string): string {
  const first = Array.from(username.trim())[0];
  return first ? first.toLocaleUpperCase('pl') : '?';
}

/** „1 odpowiedź”, „2 odpowiedzi”, „5 odpowiedzi”. */
export function repliesLabel(count: number): string {
  return `${count} ${count === 1 ? 'odpowiedź' : 'odpowiedzi'}`;
}

/** Parametry ekranu czatu z listy rozmów: `with` tylko, gdy rozmowa dotyczy mojego ogłoszenia. */
export function chatRouteParams(
  conversation: Pick<Conversation, 'listing_id' | 'with_username'>,
  listing: { seller: Pick<ListingRef['seller'], 'username'> } | undefined,
  me: string | null,
): { listingId: string; with?: string } {
  const listingId = String(conversation.listing_id);
  // Bez danych ogłoszenia podajemy `with`: dla zainteresowanego to i tak nick wystawiającego,
  // a ekran czatu używa go tylko, gdy jestem wystawiającym.
  if (!listing || listing.seller.username === me) return { listingId, with: conversation.with_username };
  return { listingId };
}

export type ChatRole = {
  /** Jestem wystawiającym. */
  amSeller: boolean;
  /** Nick drugiej osoby albo `null`, gdy wystawiający nie wybrał rozmowy. */
  peer: string | null;
  /** Wartość `with` / `to` dla backendu (tylko wystawiający). */
  withUser: string | null;
};

export function chatRole(
  listing: { seller: Pick<ListingRef['seller'], 'username'> },
  me: string | null,
  withParam: string | null,
): ChatRole {
  const amSeller = !!me && listing.seller.username === me;
  if (!amSeller) return { amSeller, peer: listing.seller.username, withUser: null };
  const peer = withParam && withParam !== me ? withParam : null;
  return { amSeller, peer, withUser: peer };
}

/** Powód, dla którego nie da się napisać wiadomości, albo `null`. */
export function composeBlockReason(
  role: ChatRole,
  listingActive: boolean,
  messageCount: number,
): string | null {
  if (role.amSeller && !role.peer) return 'Wybierz rozmowę z listy czatów.';
  if (messageCount > 0) return null;
  if (role.amSeller) return 'Odpowiesz, gdy ta osoba napisze w sprawie ogłoszenia.';
  if (!listingActive) return 'Ogłoszenie jest zamknięte. Nie można zacząć nowej rozmowy.';
  return null;
}

/** Czytelny komunikat błędu czatu; `raw`, gdy tekst pochodzi z serwera (bez tłumaczenia). */
export function chatErrorText(error: unknown, amSeller: boolean): { text: string; raw: boolean } {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return {
        text: amSeller
          ? 'Odpowiadasz tylko osobom, które napisały w sprawie ogłoszenia.'
          : 'Przy cudzym ogłoszeniu piszesz tylko z wystawiającym.',
        raw: false,
      };
    }
    if (error.status === 409) return { text: 'Ogłoszenie jest zamknięte. Nie można zacząć nowej rozmowy.', raw: false };
    if (error.status === 404) return { text: 'Nie ma takiego ogłoszenia.', raw: false };
  }
  return { text: describeError(error), raw: true };
}

export function isMine(message: Pick<Message, 'sender'>, me: string | null): boolean {
  return !!me && message.sender === me;
}

/** Podgląd ostatniej wiadomości w jednym wierszu. */
export function previewText(message: Pick<Message, 'body'>): string {
  return message.body.replace(/\s+/g, ' ').trim();
}

/** Tekst do wysłania albo `null`, gdy pusty lub za długi. */
export function cleanText(text: string, max: number): string | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

/** Post był edytowany (backend odświeża `updated_at`). */
export function wasEdited(post: { created_at: string; updated_at: string }): boolean {
  return parseApiDate(post.updated_at).getTime() - parseApiDate(post.created_at).getTime() > 1_000;
}

/**
 * Tag tak, jak zapisze go backend: małe litery, `-` zamiast spacji, tylko litery PL/EN,
 * cyfry, `-` i `_` (np. „#Hot Air” → „hot-air”). Może wyjść pusty.
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLocaleLowerCase('pl')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9ąćęłńóśźż_-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
}

/** Dodaje tagi z tekstu (oddzielone przecinkami): bez pustych i powtórek, przycięte, najwyżej TAGS_MAX. */
export function addTags(current: readonly string[], input: string): string[] {
  const next = [...current];
  for (const part of input.split(',')) {
    const tag = normalizeTag(part).slice(0, TAG_MAX);
    if (tag && !next.includes(tag) && next.length < TAGS_MAX) next.push(tag);
  }
  return next;
}

/** Wpisywanie tagów: wszystko przed ostatnim przecinkiem trafia do listy, reszta zostaje w polu. */
export function splitTagDraft(current: readonly string[], text: string): { tags: string[]; draft: string } {
  const cut = text.lastIndexOf(',');
  if (cut < 0) return { tags: [...current], draft: text };
  return { tags: addTags(current, text.slice(0, cut)), draft: text.slice(cut + 1).trimStart() };
}

/** Podpowiedzi z popularnych tagów: jeszcze niewybrane i pasujące do wpisywanego tekstu. */
export function tagSuggestions(
  popular: readonly string[],
  current: readonly string[],
  draft: string,
  limit = 8,
): string[] {
  const needle = normalizeTag(draft);
  return popular.filter((tag) => !current.includes(tag) && (!needle || tag.includes(needle))).slice(0, limit);
}

/** Lista tagów do pokazania jako filtry: popularne, a wybrany zawsze na początku. */
export function filterTags(popular: readonly string[], selected: string | null): string[] {
  if (!selected || popular.includes(selected)) return [...popular];
  return [selected, ...popular];
}
