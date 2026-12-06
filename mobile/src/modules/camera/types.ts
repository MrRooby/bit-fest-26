/**
 * Typy publiczne modułu aparatu: kontrakt między modułem a GUI.
 * Kształty odpowiedzi API odpowiadają `docs/vlm/api_contract.md` i `API.md` (FARTEK-API).
 */

// ---------- Zdjęcia ----------

export type LocalPhoto = {
  /** `file://` w katalogu aplikacji, zawsze JPEG po obróbce (bez EXIF, orientacja w pikselach). */
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
};

export type PhotoErrorCode =
  /** Brak aplikacji obsługującej ACTION_IMAGE_CAPTURE. */
  | 'no_camera_app'
  /** Dekodowanie lub kodowanie się nie udało (np. brak pamięci, uszkodzony plik). */
  | 'processing_failed'
  /** Brak miejsca lub błąd zapisu. */
  | 'storage_failed'
  /** Inny błąd pickera. */
  | 'picker_failed';

export type CaptureResult =
  | { kind: 'ok'; photo: LocalPhoto }
  | { kind: 'cancelled' }
  | { kind: 'permission_denied'; canAskAgain: boolean }
  | { kind: 'error'; code: PhotoErrorCode; message: string };

/** Gdzie trwale trafia zdjęcie po obróbce. */
export type PhotoBucket = 'identification_scans' | 'pending_uploads';

/**
 * Dowolne dane GUI opisujące, po co robione jest zdjęcie (np. `{ purpose: 'identify', scanType: 'pcb' }`).
 * Zapisywane przed otwarciem aparatu, żeby po ubiciu aplikacji przez system wiedzieć, dokąd przekazać zdjęcie.
 */
export type CaptureContext = Record<string, unknown>;

export type RecoveredCapture = {
  context: CaptureContext | null;
  bucket: PhotoBucket;
  result: CaptureResult;
};

export type CameraPermission = 'granted' | 'denied' | 'blocked';

// ---------- API ----------

export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'no_server'
  | 'too_large'
  | 'unsupported'
  | 'validation'
  | 'rate_limited'
  | 'ai_disabled'
  | 'ai_busy'
  | 'ai_upstream'
  | 'ai_timeout'
  | 'not_found'
  | 'unauthorized'
  | 'server';

export type ApiError = {
  kind: ApiErrorKind;
  status?: number;
  /** Gotowy komunikat po polsku z backendu (`message` albo `detail`), jeśli był. */
  message?: string;
  /** Z nagłówka `Retry-After` (429, 503). */
  retryAfterSec?: number;
};

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export type ScanType = 'pcb' | 'device';
export type TrustRank = 'new' | 'confirmed' | 'trusted' | 'verified';
export type VerificationStatus = 'confirmed' | 'candidate' | 'visual_only' | 'generic';
export type ImageItemType = 'component' | 'device' | 'listing' | 'instruction' | 'user';

export type ComponentCandidate = {
  id: number;
  part_number: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
  trust_points: number;
  match_reason: string;
};

export type IdentificationStatus = {
  enabled: boolean;
  scan_types: ScanType[];
  max_image_mb: number;
  provider_type: 'local' | 'cloud';
};

export type BBox = { x: number; y: number; w: number; h: number };

export type KnownDeviceComponent = {
  component_id: number;
  part_number: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
  quantity: number;
  trust_points: number;
};

export type IdentifiedDevice = {
  manufacturer: string | null;
  model: string | null;
  matched_device_id: number | null;
  manufacturer_doc_url: string | null;
  trust_points: number | null;
  trust_rank: TrustRank | null;
  known_components: KnownDeviceComponent[];
  expected_components?: KnownDeviceComponent[];
};

export type IdentifiedDetection = {
  category: string;
  name: string;
  manufacturer: string | null;
  part_number: string | null;
  package_type: string | null;
  ocr_marking: string | null;
  function_description: string;
  reusability_note: string | null;
  confidence: number;
  bbox: BBox | null;
  matched_component_id: number | null;
  trust_points: number | null;
  trust_rank: TrustRank | null;
  doc_url: string | null;
  doc_source: 'manufacturer' | 'alldatasheet' | 'alldatasheet_search' | null;
  smd_lookup_url: string | null;
  verification?: VerificationStatus;
  candidates?: ComponentCandidate[];
};

export type IdentificationResponse = {
  summary: string;
  scan_type: ScanType;
  prompt_version: string;
  model: string;
  device: IdentifiedDevice;
  detections: IdentifiedDetection[];
};

export type ImageMeta = {
  id: number;
  item_type: ImageItemType;
  item_id: number;
  mime_type: string;
  size_bytes: number;
  author: string | null;
  license: string | null;
  source_url: string | null;
  uploaded_by: string;
  created_at: string;
  url: string;
};

// ---------- Kolejka uploadu ----------

export type QueueEntryStatus = 'waiting_for_item' | 'pending' | 'uploading' | 'failed';

export type QueueEntry = {
  id: string;
  localUri: string;
  sizeBytes: number;
  status: QueueEntryStatus;
  /** Szkic formularza, do którego należy zdjęcie, zanim powstanie rekord. */
  draftId: string | null;
  itemType: ImageItemType | null;
  itemId: number | null;
  attempts: number;
  lastError: ApiError | null;
  createdAt: number;
};
