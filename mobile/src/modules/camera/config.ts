/**
 * Stałe i konfiguracja modułu aparatu.
 *
 * Moduł nie zna ekranów wyboru serwera i użytkownika, więc adres serwera i nick
 * dostaje z zewnątrz przez `configureCamera`. Dzięki temu wspólny klient API
 * aplikacji może powstać niezależnie.
 */

/** Dłuższy bok wysyłanego zdjęcia (backend i tak skaluje do 1280 px dla VLM). */
export const MAX_IMAGE_SIDE_PX = 1600;

/** Jakość JPEG po obróbce na telefonie (0..1). */
export const JPEG_QUALITY = 0.85;

/** Limit uploadu `/api/images` (`IMAGE_MAX_UPLOAD_MB` w backendzie). */
export const IMAGES_MAX_UPLOAD_MB = 25;

/** Zapasowy limit skanu AI, gdy nie znamy jeszcze `max_image_mb` z `/status`. */
export const IDENTIFY_DEFAULT_MAX_MB = 10;

/** Timeouty w ms (`docs/vlm/api_contract.md`: identify ≥ 75 s). */
export const TIMEOUT_IDENTIFY_MS = 75_000;
export const TIMEOUT_IMAGES_MS = 30_000;
export const TIMEOUT_STATUS_MS = 5_000;

/** Minimalna wolna przestrzeń na dysku przed zapisem zdjęcia. */
export const MIN_FREE_DISK_BYTES = 20 * 1024 * 1024;

/** Ile razy kolejka próbuje wysłać zdjęcie przy błędach przejściowych. */
export const QUEUE_MAX_ATTEMPTS = 5;

/** Po jakim czasie porzucony szkic (zdjęcia bez rekordu) jest sprzątany. */
export const QUEUE_STALE_DRAFT_MS = 7 * 24 * 60 * 60 * 1000;

export type CameraConfig = {
  /** Adres wybranego serwera, np. `http://192.168.1.10:8000`. `null` = nie wybrano. */
  getBaseUrl: () => string | null;
  /** Nick bieżącego użytkownika do nagłówka `X-User`. `null` = nie wybrano. */
  getUsername: () => string | null;
};

let config: CameraConfig = {
  getBaseUrl: () => null,
  getUsername: () => null,
};

export function configureCamera(next: Partial<CameraConfig>): void {
  config = { ...config, ...next };
}

export function getCameraConfig(): CameraConfig {
  return config;
}
