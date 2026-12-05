/**
 * Przepływ skanu AI bez GUI: zdjęcie → zapis w historii → `/identify` → wynik w SQLite.
 * Hooki (`hooks/`) to cienkie nakładki na te funkcje.
 *
 * Kolejność jest celowa: skan trafia do bazy jako `pending_upload` PRZED wysłaniem,
 * więc przy braku sieci albo zamknięciu aplikacji zostaje w historii i można go ponowić.
 */
import { File } from 'expo-file-system';

import {
  cleanupOrphans,
  deletePhoto,
  identify,
  pickFromGallery,
  takePhoto,
  type ApiError,
  type ApiErrorKind,
  type CaptureResult,
  type LocalPhoto,
  type RecoveredCapture,
  type ScanType,
} from '../camera';
import type { LocalScan, ScanRepository } from './storage/identificationDb';

/** Kontekst zapisywany przed otwarciem aparatu (patrz `recoverPendingCapture`). */
export type IdentifyCaptureContext = { purpose: 'identify'; scanType: ScanType };

export type ScanOutcome =
  /** Zdjęcie nie powstało (anulowanie, brak uprawnień, błąd aparatu). Nic nie trafiło do historii. */
  | { kind: 'capture'; result: Exclude<CaptureResult, { kind: 'ok' }> }
  /** Skan jest w historii; `error` ustawiony, gdy wysyłka się nie udała. */
  | { kind: 'scan'; scan: LocalScan; error: ApiError | null };

/** Błędy, przy których ponowienie skanu ma sens (GUI pokazuje „Ponów”). */
const RETRYABLE: ReadonlySet<ApiErrorKind> = new Set<ApiErrorKind>([
  'network',
  'timeout',
  'cancelled',
  'no_server',
  'rate_limited',
  'ai_busy',
  'ai_disabled',
  'ai_upstream',
  'ai_timeout',
  'server',
]);

export function isRetryable(kind: ApiErrorKind | null): boolean {
  return kind !== null && RETRYABLE.has(kind);
}

function isIdentifyContext(context: unknown): context is IdentifyCaptureContext {
  const c = context as Partial<IdentifyCaptureContext> | null;
  return c?.purpose === 'identify' && (c.scanType === 'pcb' || c.scanType === 'device');
}

/** Wysyła istniejący skan z historii (pierwsza próba i ponowienie). */
export async function sendScan(repo: ScanRepository, localId: string, signal?: AbortSignal): Promise<ScanOutcome> {
  const scan = await repo.getScan(localId);
  if (!scan) throw new Error(`Brak skanu ${localId} w historii.`);
  if (scan.status === 'completed') return { kind: 'scan', scan, error: null };

  if (!new File(scan.photo.uri).exists) {
    const error: ApiError = { kind: 'validation', message: 'Plik zdjęcia nie istnieje na telefonie.' };
    await repo.markFailed(localId, error.kind, error.message ?? null);
    return { kind: 'scan', scan: (await repo.getScan(localId))!, error };
  }

  await repo.markProcessing(localId);
  const result = await identify(scan.photo, scan.scanType, { signal });
  if (result.ok) {
    await repo.markCompleted(localId, result.data);
    return { kind: 'scan', scan: (await repo.getScan(localId))!, error: null };
  }
  await repo.markFailed(localId, result.error.kind, result.error.message ?? null);
  return { kind: 'scan', scan: (await repo.getScan(localId))!, error: result.error };
}

/** Skan gotowego zdjęcia (np. odzyskanego po ubiciu aplikacji). */
export async function scanPhoto(
  repo: ScanRepository,
  photo: LocalPhoto,
  scanType: ScanType,
  signal?: AbortSignal,
): Promise<ScanOutcome> {
  const created = await repo.createScan(photo, scanType);
  return sendScan(repo, created.localId, signal);
}

/** Pełny przepływ: aparat albo galeria → historia → `/identify`. */
export async function captureAndScan(
  repo: ScanRepository,
  source: 'camera' | 'gallery',
  scanType: ScanType,
  signal?: AbortSignal,
): Promise<ScanOutcome> {
  const context: IdentifyCaptureContext = { purpose: 'identify', scanType };
  const captured =
    source === 'camera'
      ? await takePhoto({ bucket: 'identification_scans', context })
      : await pickFromGallery({ bucket: 'identification_scans', context });
  if (captured.kind !== 'ok') return { kind: 'capture', result: captured };
  return scanPhoto(repo, captured.photo, scanType, signal);
}

/**
 * Dokończenie skanu po ubiciu aplikacji. Zwraca `null`, gdy odzyskane zdjęcie nie dotyczy skanu AI
 * (wtedy obsługuje je inna część aplikacji, np. formularz z kolejką uploadu).
 */
export async function resumeRecoveredCapture(
  repo: ScanRepository,
  recovered: RecoveredCapture,
  signal?: AbortSignal,
): Promise<ScanOutcome | null> {
  if (!isIdentifyContext(recovered.context)) return null;
  if (recovered.result.kind !== 'ok') return { kind: 'capture', result: recovered.result };
  return scanPhoto(repo, recovered.result.photo, recovered.context.scanType, signal);
}

/** Usuwa skan z historii razem z plikiem zdjęcia. */
export async function deleteScan(repo: ScanRepository, localId: string): Promise<void> {
  const uri = await repo.deleteScan(localId);
  if (uri) deletePhoto(uri);
}

/**
 * Wołać raz przy starcie aplikacji: skany przerwane w trakcie wysyłki wracają do `pending_upload`,
 * a zdjęcia bez wpisu w historii są usuwane.
 */
export async function startIdentificationStorage(repo: ScanRepository): Promise<void> {
  await repo.resetInterrupted();
  cleanupOrphans('identification_scans', await repo.listImageUris());
}
