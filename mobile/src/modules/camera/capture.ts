/**
 * Zdjęcie z aparatu systemowego i z galerii (Photo Picker, bez uprawnień do mediów).
 *
 * Każdy wynik przechodzi przez `processImage` i `photoStore`, więc GUI dostaje gotowy `LocalPhoto`.
 *
 * Ubicie aktywności: gdy otwarta jest aplikacja aparatu, Android może zabić proces naszej aplikacji.
 * Promise z `launchCameraAsync` wtedy nigdy się nie rozwiąże. Przed otwarciem aparatu zapisujemy
 * kontekst, a przy starcie aplikacji GUI woła `recoverPendingCapture()`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';

import { getCameraPermission, ensureCameraPermission } from './permissions';
import { deleteIfInCache, persistPhoto, StorageError } from './photoStore';
import { processImage, ProcessingError } from './processImage';
import type { CaptureContext, CaptureResult, PhotoBucket, RecoveredCapture } from './types';

const PENDING_KEY = 'camera.pendingCapture.v1';

type PendingCapture = { context: CaptureContext | null; bucket: PhotoBucket; startedAt: number };

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: 'images',
  quality: 1, // kompresja dzieje się raz, w processImage
  allowsEditing: false,
  exif: false,
};

export type CaptureOptions = {
  /** Gdzie zapisać zdjęcie. Domyślnie `identification_scans`. */
  bucket?: PhotoBucket;
  /** Dane GUI do odtworzenia po ubiciu aplikacji (patrz `recoverPendingCapture`). */
  context?: CaptureContext;
};

/** Kod błędu natywnego modułu Expo (`CodedException` → `ERR_...`). */
function errorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined;
}

async function savePending(pending: PendingCapture): Promise<void> {
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

async function takePending(): Promise<PendingCapture | null> {
  const raw = await AsyncStorage.getItem(PENDING_KEY);
  await AsyncStorage.removeItem(PENDING_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingCapture;
  } catch {
    return null;
  }
}

/** Obróbka + trwały zapis jednego zasobu z pickera. */
export async function finalizeAsset(asset: ImagePicker.ImagePickerAsset, bucket: PhotoBucket): Promise<CaptureResult> {
  try {
    const processed = await processImage(asset.uri);
    deleteIfInCache(asset.uri);
    const stored = persistPhoto(processed.uri, bucket);
    return {
      kind: 'ok',
      photo: { uri: stored.uri, width: processed.width, height: processed.height, sizeBytes: stored.sizeBytes },
    };
  } catch (e) {
    if (e instanceof StorageError) return { kind: 'error', code: 'storage_failed', message: e.message };
    if (e instanceof ProcessingError) return { kind: 'error', code: 'processing_failed', message: e.message };
    return { kind: 'error', code: 'processing_failed', message: String(e) };
  }
}

async function pickerErrorToResult(e: unknown): Promise<CaptureResult> {
  const code = errorCode(e);
  if (code === 'ERR_USER_REJECTED_PERMISSIONS') {
    // Na Androidzie < 10 odmowa może dotyczyć WRITE_EXTERNAL_STORAGE, o które pyta sam picker.
    const permission = await getCameraPermission();
    return { kind: 'permission_denied', canAskAgain: permission !== 'blocked' };
  }
  if (code === 'ERR_MISSING_ACTIVITY_TO_HANDLE_INTENT') {
    return { kind: 'error', code: 'no_camera_app', message: 'Na telefonie nie ma aplikacji aparatu.' };
  }
  return { kind: 'error', code: 'picker_failed', message: e instanceof Error ? e.message : String(e) };
}

export async function takePhoto(options: CaptureOptions = {}): Promise<CaptureResult> {
  const bucket = options.bucket ?? 'identification_scans';
  const permission = await ensureCameraPermission();
  if (permission !== 'granted') {
    return { kind: 'permission_denied', canAskAgain: permission === 'denied' };
  }

  await savePending({ context: options.context ?? null, bucket, startedAt: Date.now() });
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
  } catch (e) {
    await takePending();
    return pickerErrorToResult(e);
  }
  await takePending();

  if (result.canceled || result.assets.length === 0) return { kind: 'cancelled' };
  return finalizeAsset(result.assets[0], bucket);
}

export async function pickFromGallery(options: CaptureOptions = {}): Promise<CaptureResult> {
  const [first] = await pickManyFromGallery(1, options);
  return first;
}

/** Wiele zdjęć naraz (formularze katalogu, ogłoszeń, instrukcji). Zawsze zwraca co najmniej jeden wynik. */
export async function pickManyFromGallery(limit: number, options: CaptureOptions = {}): Promise<CaptureResult[]> {
  const bucket = options.bucket ?? 'pending_uploads';
  await savePending({ context: options.context ?? null, bucket, startedAt: Date.now() });
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      ...PICKER_OPTIONS,
      allowsMultipleSelection: limit > 1,
      selectionLimit: Math.max(1, limit),
    });
  } catch (e) {
    await takePending();
    return [await pickerErrorToResult(e)];
  }
  await takePending();

  if (result.canceled || result.assets.length === 0) return [{ kind: 'cancelled' }];
  const out: CaptureResult[] = [];
  // Po kolei, nie równolegle: kilka zdekodowanych zdjęć naraz to ryzyko braku pamięci.
  for (const asset of result.assets) out.push(await finalizeAsset(asset, bucket));
  return out;
}

/**
 * Wołać raz przy starcie aplikacji (główny komponent).
 * Zwraca zdjęcie, które zostało zrobione, zanim system zabił aplikację, razem z kontekstem GUI.
 * `null`, gdy nie ma nic do odzyskania.
 */
export async function recoverPendingCapture(): Promise<RecoveredCapture | null> {
  const pending = await takePending();
  const native = await ImagePicker.getPendingResultAsync();
  if (!native) return null;

  const bucket = pending?.bucket ?? 'identification_scans';
  const context = pending?.context ?? null;

  if ('code' in native) {
    return { context, bucket, result: { kind: 'error', code: 'picker_failed', message: native.message } };
  }
  if (native.canceled || native.assets.length === 0) return null;
  return { context, bucket, result: await finalizeAsset(native.assets[0], bucket) };
}
