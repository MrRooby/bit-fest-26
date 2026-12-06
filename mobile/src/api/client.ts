/**
 * Klient API backendu (docs/backend/endpoints.md). Nagłówek `X-User` z nickiem zamiast logowania.
 *
 * Backend zwraca błędy w dwóch formatach:
 * - moduły główne: `{"detail": "tekst"}` albo walidacja FastAPI `{"detail": [{"msg": ...}]}`,
 * - identyfikacja i asystent AI: `{"error": "kod", "message": "tekst"}`.
 */

export const DEFAULT_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly status: number;
  /** Kod z `{"error": ...}` (moduły AI), jeśli był. */
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Brak połączenia z serwerem albo przekroczony czas. */
export class NetworkError extends Error {
  readonly timedOut: boolean;

  constructor(message: string, timedOut = false) {
    super(message);
    this.name = 'NetworkError';
    this.timedOut = timedOut;
  }
}

/**
 * Adres wpisany przez użytkownika → adres bazowy serwera.
 * `192.168.1.10:8000` → `http://192.168.1.10:8000`; usuwa końcowe `/` i `/api`.
 * Zwraca `null`, gdy adres jest pusty albo niepoprawny.
 */
export function normalizeServerUrl(input: string): string | null {
  let text = input.trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`;
  // Bez klasy URL: jej implementacja w React Native bywa niepełna.
  const match = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)$/i.exec(text);
  if (!match) return null;
  const protocol = match[1].toLowerCase();
  const host = match[2];
  if (!/^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/i.test(host)) return null;
  const hostname = host.replace(/:\d+$/, '');
  if (!hostname || hostname.startsWith('.') || hostname.endsWith('.')) return null;
  let path = match[3].replace(/\/+$/, '');
  if (path.toLowerCase().endsWith('/api')) path = path.slice(0, -4);
  return `${protocol}://${host.toLowerCase()}${path}`;
}

type Query = Record<string, string | number | boolean | null | undefined>;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Query;
  /** Ciało JSON. */
  json?: unknown;
  /** Ciało w innej postaci (np. `FormData`). */
  body?: BodyInit;
  username?: string | null;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return params.length ? `${url}?${params.join('&')}` : url;
}

/** Komunikat z ciała błędu w formacie backendu albo `null`. */
export function errorMessage(body: unknown): { message: string | null; code: string | null } {
  if (typeof body !== 'object' || body === null) return { message: null, code: null };
  const b = body as Record<string, unknown>;
  if (typeof b.message === 'string') {
    return { message: b.message, code: typeof b.error === 'string' ? b.error : null };
  }
  if (typeof b.detail === 'string') return { message: b.detail, code: null };
  if (Array.isArray(b.detail)) {
    const messages = b.detail
      .map((item) => (typeof item === 'object' && item && 'msg' in item ? String(item.msg) : null))
      .filter((m): m is string => !!m);
    if (messages.length) return { message: messages.join('; '), code: null };
  }
  return { message: null, code: null };
}

function statusMessage(status: number): string {
  if (status === 404) return 'Nie znaleziono.';
  if (status === 401) return 'Wybierz użytkownika.';
  if (status === 403) return 'Brak uprawnień.';
  if (status === 413) return 'Plik jest za duży.';
  if (status === 429) return 'Za dużo zapytań. Spróbuj za chwilę.';
  if (status >= 500) return 'Błąd serwera. Spróbuj później.';
  return `Błąd ${status}.`;
}

export async function apiRequest<T>(baseUrl: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, json, body, username, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (username) headers['X-User'] = username;
  let payload: BodyInit | undefined = body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(json);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  let response: Response;
  try {
    response = await fetch(buildUrl(baseUrl, path, query), {
      method,
      headers,
      body: payload,
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new NetworkError(
      timedOut ? 'Serwer nie odpowiada.' : 'Brak połączenia z serwerem.',
      timedOut,
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown = null;
  let parseFailed = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
      parseFailed = true;
    }
  }
  if (!response.ok) {
    const { message, code } = errorMessage(data);
    throw new ApiError(response.status, message ?? statusMessage(response.status), code);
  }
  if (parseFailed) {
    throw new ApiError(response.status, 'Nieprawidłowa odpowiedź serwera.');
  }
  return data as T;
}

/** Tekst błędu do pokazania użytkownikowi. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  return 'Coś poszło nie tak.';
}
