/**
 * Czysta logika czatu z AI Kaczką: historia dla `/api/assistant/ask`, walidacja pytania,
 * komunikaty błędów z kontraktu i linki źródeł do ekranów aplikacji.
 */
import type { AssistantSource, ChatMessage, HistoryTurn } from './types';

export const WELCOME_TEXT = 'Kwa! Jestem Naczelny Złomiarz. Pogadajmy o odzysku elektroniki — co dziś naprawiasz?';

/** Limit z kontraktu, gdy `/status` jeszcze nie odpowiedział. */
export const DEFAULT_MAX_QUESTION_CHARS = 1000;
/** Ile ostatnich wiadomości (pełnych par) wysyłać. Serwer i tak bierze domyślnie 6. */
export const HISTORY_MAX_MESSAGES = 8;
/** Twardy limit długości elementu historii w schemacie (`HARD_MAX_MESSAGE_CHARS`). */
export const HISTORY_MAX_CHARS = 8000;
/** Kontrakt: timeout klienta co najmniej 75 s. */
export const ASK_TIMEOUT_MS = 90_000;
/** `assistant_busy` bez nagłówka `Retry-After`: ponów po ok. 5 s. */
export const BUSY_FALLBACK_SEC = 5;

export function welcomeMessage(): ChatMessage {
  return { id: 'welcome', role: 'assistant', text: WELCOME_TEXT, welcome: true };
}

/**
 * Historia: tylko pełne pary pytanie → odpowiedź, od najstarszej, zaczyna się od `user`
 * i kończy na `assistant`. Powitanie i pytania bez odpowiedzi są pomijane.
 */
export function buildHistory(messages: readonly ChatMessage[], maxMessages = HISTORY_MAX_MESSAGES): HistoryTurn[] {
  const pairs: [HistoryTurn, HistoryTurn][] = [];
  for (let i = 0; i < messages.length - 1; i++) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question.role !== 'user' || question.failed) continue;
    if (answer.role !== 'assistant' || answer.welcome) continue;
    const q = question.text.trim();
    const a = answer.text.trim();
    if (!q || !a) continue;
    pairs.push([
      { role: 'user', content: q.slice(0, HISTORY_MAX_CHARS) },
      { role: 'assistant', content: a.slice(0, HISTORY_MAX_CHARS) },
    ]);
    i++;
  }
  const keep = Math.max(0, Math.floor(maxMessages / 2));
  return pairs.slice(pairs.length - keep).flat();
}

/** Błąd pytania przed wysłaniem albo `null`. Limit liczony po obcięciu spacji, jak w backendzie. */
export function questionError(text: string, maxChars: number): string | null {
  const q = text.trim();
  if (!q) return 'Wpisz pytanie.';
  if (q.length > maxChars) return `Pytanie może mieć najwyżej ${maxChars} znaków.`;
  return null;
}

/** Ile znaków zostało, gdy użytkownik zbliża się do limitu (od 80%), inaczej `null`. */
export function charsLeft(text: string, maxChars: number): number | null {
  const used = text.trim().length;
  return used >= maxChars * 0.8 ? maxChars - used : null;
}

/** Ekran aplikacji dla źródła odpowiedzi albo `null`. */
export function sourceHref(source: Pick<AssistantSource, 'type' | 'id'>): string | null {
  if (!Number.isInteger(source.id) || source.id < 1) return null;
  switch (source.type) {
    case 'component':
      return `/component/${source.id}`;
    case 'device':
      return `/device/${source.id}`;
    case 'instruction':
      return `/instruction/${source.id}`;
    case 'inventory_item':
      return `/stock/${source.id}`;
    default:
      return null;
  }
}

export type AskFailureInput = {
  /** Kod HTTP; `null` = brak odpowiedzi serwera. */
  status: number | null;
  /** Pole `error` z ciała odpowiedzi. */
  code: string | null;
  /** Pole `message` (gotowy komunikat po polsku z serwera). */
  message: string | null;
  retryAfterSec: number | null;
  timedOut?: boolean;
};

export type AskFailure = {
  text: string;
  /** Tekst z serwera: bez tłumaczenia. */
  raw: boolean;
  /** Czy pokazać „Ponów”. */
  retry: boolean;
  /** Po ilu sekundach wolno ponowić (429, 503 busy). */
  retryAfterSec: number | null;
  /** Moduł wyłączony: odśwież `/status`. */
  disabled: boolean;
};

/** Reakcja na błąd według tabeli „Błędy” w docs/llm/api_contract.md. */
export function classifyAskError(input: AskFailureInput): AskFailure {
  const { status, code, message, retryAfterSec } = input;
  const server = (fallback: string) => (message ? { text: message, raw: true } : { text: fallback, raw: false });
  const base = { retry: false, retryAfterSec: null, disabled: false };

  if (status === null) {
    return {
      ...base,
      text: input.timedOut ? 'Naczelny Złomiarz nie odpowiedział na czas. Spróbuj ponownie.' : 'Brak połączenia z serwerem.',
      raw: false,
      retry: true,
    };
  }
  if (status === 503 && code === 'assistant_disabled') {
    return { ...base, ...server('Asystent AI jest wyłączony na tym serwerze.'), disabled: true };
  }
  if (status === 429 || (status === 503 && code === 'assistant_busy')) {
    const wait = retryAfterSec ?? (status === 503 ? BUSY_FALLBACK_SEC : null);
    return {
      ...base,
      ...server(status === 429 ? 'Za dużo pytań naraz. Spróbuj za chwilę.' : 'Naczelny Złomiarz jest teraz zajęty. Spróbuj za chwilę.'),
      retry: true,
      retryAfterSec: wait,
    };
  }
  if (status === 401) return { ...base, ...server('Wybierz użytkownika w Ustawieniach.') };
  if (status === 404 && code === 'user_not_found') {
    return { ...base, ...server('Nie znaleziono użytkownika na tym serwerze.') };
  }
  if (status === 422) return { ...base, ...server('Serwer odrzucił pytanie.') };
  if (status === 502 || status === 504) {
    return {
      ...base,
      ...server(status === 504 ? 'Model AI nie odpowiedział na czas.' : 'Model AI zwrócił błąd.'),
      retry: true,
    };
  }
  // Serwer bez routera asystenta (zwykłe 404 FastAPI bez pola `error`).
  if (status === 404 || status === 405) return { ...base, text: 'Ten serwer nie ma asystenta AI.', raw: false, disabled: true };
  return { ...base, ...server('Błąd serwera. Spróbuj później.'), retry: true };
}

/** Jak długo kaczka „mówi” odpowiedź: proporcjonalnie do długości, w granicach 1,2–6 s. */
export function talkDurationMs(text: string): number {
  return Math.min(6000, Math.max(1200, text.length * 28));
}

let counter = 0;
export function messageId(): string {
  counter += 1;
  return `m${Date.now().toString(36)}${counter}`;
}
