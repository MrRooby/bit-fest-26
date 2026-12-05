/**
 * Upload zdjęć do backendu: `/api/identification/*` i `/api/images`.
 *
 * - Multipart na natywnym Expo SDK 58 (`expo/fetch`) wysyła `expo-file-system` `File` (ma `.bytes()`),
 *   a na webie `Blob`. Nagłówka `Content-Type` NIE ustawiamy:
 *   `fetch` sam doda `multipart/form-data; boundary=...`, a ręczny nagłówek bez boundary daje 422.
 * - `fetch` w RN nie ma timeoutu, więc używamy `AbortController`.
 * - Dwa formaty błędów: identyfikacja `{error, message}`, reszta API (`HTTPException`) `{detail}`.
 * - Brak automatycznych ponowień zapytań do AI (koszt, rate limit). GUI dostaje `retryAfterSec`.
 */
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import {
  getCameraConfig,
  IDENTIFY_DEFAULT_MAX_MB,
  IMAGES_MAX_UPLOAD_MB,
  TIMEOUT_IDENTIFY_MS,
  TIMEOUT_IMAGES_MS,
  TIMEOUT_STATUS_MS,
} from './config';
import type {
  ApiError,
  ApiErrorKind,
  ApiResult,
  IdentificationResponse,
  IdentificationStatus,
  ImageItemType,
  ImageMeta,
  LocalPhoto,
  ScanType,
} from './types';

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: FormData;
  timeoutMs: number;
  signal?: AbortSignal;
  requireUser?: boolean;
};

/** Ostatni znany `max_image_mb` z `/status` (limit skanu AI na tym serwerze). */
let identifyMaxMb = IDENTIFY_DEFAULT_MAX_MB;

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return undefined;
}

function kindFor(status: number, code: string | undefined): ApiErrorKind {
  switch (status) {
    case 401:
      return 'unauthorized';
    case 404:
      return 'not_found';
    case 413:
      return 'too_large';
    case 415:
      return 'unsupported';
    case 422:
      return 'validation';
    case 429:
      return 'rate_limited';
    case 502:
      return code === 'ai_upstream_error' ? 'ai_upstream' : 'server';
    case 503:
      if (code === 'ai_busy') return 'ai_busy';
      if (code === 'ai_disabled') return 'ai_disabled';
      return 'server';
    case 504:
      return code === 'ai_timeout' ? 'ai_timeout' : 'server';
    default:
      return 'server';
  }
}

export async function toApiError(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Pusta odpowiedź albo nie-JSON (np. strona błędu z proxy).
  }
  const obj = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const code = typeof obj.error === 'string' ? obj.error : undefined;
  const message =
    typeof obj.message === 'string' ? obj.message : typeof obj.detail === 'string' ? obj.detail : undefined;
  return {
    kind: kindFor(response.status, code),
    status: response.status,
    message,
    retryAfterSec: parseRetryAfter(response.headers.get('Retry-After')),
  };
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`;
}

async function request<T>(path: string, options: RequestOptions): Promise<ApiResult<T>> {
  const { getBaseUrl, getUsername } = getCameraConfig();
  const baseUrl = getBaseUrl();
  if (!baseUrl) return { ok: false, error: { kind: 'no_server', message: 'Nie wybrano serwera.' } };

  const username = getUsername();
  if (options.requireUser && !username) {
    return { ok: false, error: { kind: 'unauthorized', message: 'Najpierw wybierz użytkownika.' } };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (username) headers['X-User'] = username;

  try {
    const response = await fetch(joinUrl(baseUrl, path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body,
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, error: await toApiError(response) };
    return { ok: true, data: (await response.json()) as T };
  } catch (e) {
    if (timedOut) return { ok: false, error: { kind: 'timeout' } };
    if (controller.signal.aborted) return { ok: false, error: { kind: 'cancelled' } };
    // RN: `TypeError: Network request failed` (brak sieci, DNS, odrzucone połączenie, blokada cleartext).
    return { ok: false, error: { kind: 'network', message: e instanceof Error ? e.message : String(e) } };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

function createPhotoPart(photo: LocalPhoto): Blob | Promise<Blob> {
  if (Platform.OS === 'web') {
    return fetch(photo.uri).then((res) => res.blob());
  }
  // Expo SDK 58 `expo/fetch` wymaga obiektu z `.bytes()` (`expo-file-system` `File`) zamiast `{ uri, name, type }`.
  return new File(photo.uri);
}

function tooLarge(photo: LocalPhoto, limitMb: number): ApiError | null {
  if (photo.sizeBytes <= limitMb * 1024 * 1024) return null;
  return { kind: 'too_large', message: `Zdjęcie przekracza limit ${limitMb} MB.` };
}

export async function getIdentificationStatus(signal?: AbortSignal): Promise<ApiResult<IdentificationStatus>> {
  const result = await request<IdentificationStatus>('/api/identification/status', {
    timeoutMs: TIMEOUT_STATUS_MS,
    signal,
  });
  if (result.ok) identifyMaxMb = result.data.max_image_mb;
  return result;
}

export async function identify(
  photo: LocalPhoto,
  scanType: ScanType,
  options: { signal?: AbortSignal } = {},
): Promise<ApiResult<IdentificationResponse>> {
  const localError = tooLarge(photo, identifyMaxMb);
  if (localError) return { ok: false, error: localError };

  const form = new FormData();
  const part = createPhotoPart(photo);
  if (part instanceof Promise) {
    form.append('file', await part, 'photo.jpg');
  } else {
    form.append('file', part);
  }
  form.append('scan_type', scanType);
  return request<IdentificationResponse>('/api/identification/identify', {
    method: 'POST',
    body: form,
    timeoutMs: TIMEOUT_IDENTIFY_MS,
    signal: options.signal,
  });
}

export async function uploadImage(
  photo: LocalPhoto,
  itemType: ImageItemType,
  itemId: number,
  options: { signal?: AbortSignal } = {},
): Promise<ApiResult<ImageMeta>> {
  const localError = tooLarge(photo, IMAGES_MAX_UPLOAD_MB);
  if (localError) return { ok: false, error: localError };

  const form = new FormData();
  const part = createPhotoPart(photo);
  if (part instanceof Promise) {
    form.append('file', await part, 'photo.jpg');
  } else {
    form.append('file', part);
  }
  form.append('item_type', itemType);
  form.append('item_id', String(itemId));
  return request<ImageMeta>('/api/images', {
    method: 'POST',
    body: form,
    timeoutMs: TIMEOUT_IMAGES_MS,
    signal: options.signal,
    requireUser: true,
  });
}

/** Tylko do testów. */
export function __resetUploadStateForTests(): void {
  identifyMaxMb = IDENTIFY_DEFAULT_MAX_MB;
}
