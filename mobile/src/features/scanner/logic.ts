/**
 * Czysta logika skanera: wynik `/api/identification/identify` → części z wyceną,
 * ranking do sceny, podsumowanie worka, parametry formularza ogłoszenia, kadry części i komunikaty błędów.
 */
import type { ScanContext, ScanDetectedItem } from '@/features/assistant/types';
import { formatPrice, pickMedian } from '@/features/market/logic';
import type { Medians } from '@/features/market/types';
import type {
  ApiError,
  BBox,
  CaptureResult,
  IdentificationResponse,
  IdentifiedDevice,
  VerificationStatus,
} from '@/modules/camera/types';

import type { ScanItem, ScanResult } from './types';

/** Ile części kaczka wskazuje w narożnikach (SCREEN_PLAN.md, akt 3). */
export const TOP_COUNT = 4;

export function deviceTitle(device: Pick<IdentifiedDevice, 'manufacturer' | 'model'> | null | undefined): string | null {
  if (!device) return null;
  const title = [device.manufacturer, device.model]
    .map((v) => (v ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return title || null;
}

/**
 * Części z wyniku VLM. Przy dopasowanym urządzeniu dochodzą jego znane komponenty z bazy,
 * których VLM nie wykrył osobno (po `component_id`).
 */
export function itemsFromIdentification(response: IdentificationResponse): ScanItem[] {
  const items: ScanItem[] = response.detections.map((d, i) => ({
    key: `d${i}`,
    name: d.name.trim() || d.category,
    detail: d.part_number?.trim() || d.ocr_marking?.trim() || null,
    category: d.category || null,
    componentId: d.matched_component_id,
    quantity: 1,
    confidence: d.confidence,
    bbox: d.bbox,
    origin: 'detected',
    unitPrice: null,
    verification: d.verification,
    candidates: d.candidates,
    functionDescription: d.function_description?.trim() || null,
    reusabilityNote: d.reusability_note?.trim() || null,
    docUrl: d.doc_url ?? null,
    smdLookupUrl: d.smd_lookup_url ?? null,
  }));
  const detected = new Set(items.map((i) => i.componentId).filter((id): id is number => id != null));
  for (const known of response.device?.known_components ?? []) {
    if (detected.has(known.component_id)) continue;
    detected.add(known.component_id);
    items.push({
      key: `k${known.component_id}`,
      name: known.name,
      detail: known.part_number || null,
      category: known.category,
      componentId: known.component_id,
      quantity: Math.max(1, known.quantity),
      confidence: null,
      bbox: null,
      origin: 'known',
      unitPrice: null,
    });
  }
  return items;
}

/**
 * Spodziewane komponenty urządzenia z bazy, których nie ma ani w wykryciach VLM,
 * ani w `known_components` (deduplikacja po `component_id`).
 */
export function expectedItemsFromIdentification(response: IdentificationResponse): ScanItem[] {
  const seen = new Set<number>();
  for (const d of response.detections) {
    if (d.matched_component_id != null) seen.add(d.matched_component_id);
  }
  for (const known of response.device?.known_components ?? []) {
    seen.add(known.component_id);
  }
  const expected: ScanItem[] = [];
  for (const item of response.device?.expected_components ?? []) {
    if (seen.has(item.component_id)) continue;
    seen.add(item.component_id);
    expected.push({
      key: `e${item.component_id}`,
      name: item.name,
      detail: item.part_number || null,
      category: item.category,
      componentId: item.component_id,
      quantity: Math.max(1, item.quantity),
      confidence: null,
      bbox: null,
      origin: 'expected',
      unitPrice: null,
    });
  }
  return expected;
}

const VERIFICATION_META: Record<VerificationStatus, { label: string; tone: 'good' | 'default' | 'warn' }> = {
  confirmed: { label: 'Potwierdzony', tone: 'good' },
  candidate: { label: 'Kandydat', tone: 'default' },
  visual_only: { label: 'Tylko wizualnie', tone: 'warn' },
  generic: { label: 'Ogólny', tone: 'default' },
};

/** Etykieta i kolor znacznika weryfikacji komponentu z VLM. */
export function verificationMeta(status?: VerificationStatus): { label: string; tone: 'good' | 'default' | 'warn' } | null {
  return status ? VERIFICATION_META[status] ?? null : null;
}

/** Statusy, przy których oznaczenie ze skanu trafia do czatu w pierwszej kolejności. */
const CHAT_VERIFIED: ReadonlySet<VerificationStatus> = new Set(['confirmed', 'candidate']);
/** Limit długości jednego oznaczenia w `scan_context` (backend i tak przycina do 80). */
const MAX_PART_NUMBER_CHARS = 80;

function toScanDetectedItem(item: ScanItem): ScanDetectedItem {
  return {
    name: item.name.trim().slice(0, 150) || item.category?.trim().slice(0, 150) || 'Element',
    detail: item.detail?.trim().slice(0, MAX_PART_NUMBER_CHARS) || null,
    category: item.category?.trim().slice(0, 80) || null,
    quantity: Math.max(1, Math.trunc(item.quantity || 1)),
    verification: item.verification ?? null,
    component_id: item.componentId ?? null,
    function_description: item.functionDescription?.trim().slice(0, 300) || null,
    reusability_note: item.reusabilityNote?.trim().slice(0, 300) || null,
    origin: item.origin ?? null,
  };
}

/**
 * Pełny kontekst skanu przekazywany do czatu z AI Kaczką (`/api/assistant/ask`).
 * Priorytetyzuje oznaczenia `confirmed` i `candidate` w `part_numbers`, dołącza pozostałe
 * niepuste oznaczenia (do 12) oraz pełne listy `detected_items` i `expected_items`.
 */
export function scanContextFromResult(
  result: Pick<ScanResult, 'deviceId' | 'deviceTitle' | 'items' | 'summary'> &
    Partial<Pick<ScanResult, 'scanType' | 'expectedItems'>>,
): ScanContext {
  const verifiedDetails = result.items
    .filter((i) => i.verification != null && CHAT_VERIFIED.has(i.verification))
    .map((i) => i.detail?.trim().slice(0, MAX_PART_NUMBER_CHARS) ?? '')
    .filter(Boolean);
  const allDetails = result.items
    .map((i) => i.detail?.trim().slice(0, MAX_PART_NUMBER_CHARS) ?? '')
    .filter(Boolean);
  const partNumbers = [...new Set([...verifiedDetails, ...allDetails])].slice(0, 12);
  return {
    scan_type: result.scanType ?? null,
    device_id: result.deviceId ?? null,
    device_name: result.deviceTitle ?? null,
    part_numbers: partNumbers,
    summary: result.summary ?? null,
    detected_items: result.items.slice(0, 30).map(toScanDetectedItem),
    expected_items: (result.expectedItems ?? []).slice(0, 20).map(toScanDetectedItem),
  };
}

export function componentIds(items: readonly ScanItem[]): number[] {
  return [...new Set(items.map((i) => i.componentId).filter((id): id is number => id != null))];
}

/** Mediana z `/api/prices/component/{id}` (miesiąc, cała historia, tydzień). */
export function priceFromInfo(info: { medians: Medians } | null | undefined): number | null {
  const median = pickMedian(info?.medians);
  return median != null && Number.isFinite(median) && median >= 0 ? median : null;
}

export function applyPrices(items: readonly ScanItem[], prices: ReadonlyMap<number, number | null>): ScanItem[] {
  return items.map((item) =>
    item.componentId != null && prices.has(item.componentId)
      ? { ...item, unitPrice: prices.get(item.componentId) ?? null }
      : item,
  );
}

export function itemValue(item: Pick<ScanItem, 'unitPrice' | 'quantity'>): number | null {
  return item.unitPrice == null ? null : item.unitPrice * item.quantity;
}

/** Od najcenniejszych; bez wyceny na końcu, wśród nich wyżej pewniejsze wykrycia. */
export function rankItems(items: readonly ScanItem[]): ScanItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const va = itemValue(a.item);
      const vb = itemValue(b.item);
      if (va != null && vb != null && va !== vb) return vb - va;
      if (va != null && vb == null) return -1;
      if (va == null && vb != null) return 1;
      const ca = a.item.confidence ?? -1;
      const cb = b.item.confidence ?? -1;
      if (ca !== cb) return cb - ca;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

/** Najcenniejsze do narożników i reszta „wrzucana” do worka. Lista musi być już posortowana. */
export function splitForScene<T>(ranked: readonly T[], top = TOP_COUNT): { top: T[]; extras: T[] } {
  return { top: ranked.slice(0, top), extras: ranked.slice(top) };
}

export type SackSummary = {
  /** Liczba części (z ilościami). */
  count: number;
  /** Suma wycenionych; `null`, gdy żadna część nie ma wyceny. */
  total: number | null;
  pricedCount: number;
  unpricedCount: number;
};

export function summarize(items: readonly ScanItem[]): SackSummary {
  let count = 0;
  let total = 0;
  let priced = 0;
  let unpriced = 0;
  for (const item of items) {
    count += item.quantity;
    const value = itemValue(item);
    if (value == null) unpriced += 1;
    else {
      priced += 1;
      total += value;
    }
  }
  return { count, total: priced > 0 ? Math.round(total * 100) / 100 : null, pricedCount: priced, unpricedCount: unpriced };
}

/** Cena na karcie: `~12 zł` albo `brak wyceny`. */
export function priceLabel(value: number | null): string {
  return value == null ? 'brak wyceny' : `~${formatPrice(Math.round(value))}`;
}

/**
 * Parametry `/listing/edit` (patrz src/app/(main)/listing/edit.tsx): typ, przedmiot, tytuł.
 * Przedmiot: rozpoznane urządzenie, a bez niego najcenniejszy dopasowany komponent.
 */
export function listingParams(result: Pick<ScanResult, 'deviceTitle' | 'deviceId' | 'items'>): Record<string, string> {
  const params: Record<string, string> = { type: 'sell' };
  const count = summarize(result.items).count;
  let title: string;
  if (result.deviceTitle) title = result.deviceTitle;
  else if (result.items.length === 1) title = result.items[0].name;
  else title = `Części z odzysku (${count} szt.)`;
  params.title = title.slice(0, 120);

  if (result.deviceId != null) params.device_id = String(result.deviceId);
  else {
    const component = result.items.find((i) => i.componentId != null);
    if (component?.componentId != null) params.component_id = String(component.componentId);
  }
  return params;
}

export type CropLayout = { width: number; height: number; left: number; top: number };

/**
 * Wycinek zdjęcia z ramką `bbox` (współrzędne 0..1) wpisany w okienko `box` (jak `object-fit: cover`):
 * rozmiar i przesunięcie całego zdjęcia w okienku z `overflow: hidden`.
 */
export function cropLayout(
  bbox: BBox,
  photo: { width: number; height: number },
  box: { width: number; height: number },
): CropLayout | null {
  if (photo.width <= 0 || photo.height <= 0 || box.width <= 0 || box.height <= 0) return null;
  const w = Math.min(1, Math.max(0.01, bbox.w));
  const h = Math.min(1, Math.max(0.01, bbox.h));
  const x = Math.min(1 - w, Math.max(0, bbox.x));
  const y = Math.min(1 - h, Math.max(0, bbox.y));
  const regionW = w * photo.width;
  const regionH = h * photo.height;
  const scale = Math.max(box.width / regionW, box.height / regionH);
  const width = photo.width * scale;
  const height = photo.height * scale;
  const left = -x * width + (box.width - regionW * scale) / 2;
  const top = -y * height + (box.height - regionH * scale) / 2;
  return { width, height, left, top };
}

export type ScanErrorView = {
  text: string;
  /** Tekst z serwera: bez tłumaczenia. */
  raw: boolean;
  /** Czy to samo zdjęcie warto wysłać ponownie. */
  retryable: boolean;
  retryAfterSec: number | null;
  /** Moduł AI wyłączony: odśwież status. */
  disabled: boolean;
};

/** Komunikat dla błędu `identify()` (tabela kodów w docs/vlm/api_contract.md). `null` = anulowano. */
export function scanErrorView(error: ApiError): ScanErrorView | null {
  const fromServer = (fallback: string) =>
    error.message ? { text: error.message, raw: true } : { text: fallback, raw: false };
  const base = { retryable: false, retryAfterSec: null, disabled: false };
  const wait = error.retryAfterSec ?? null;
  switch (error.kind) {
    case 'cancelled':
      return null;
    case 'too_large':
      return { ...base, ...fromServer('Zdjęcie jest za duże.') };
    case 'unsupported':
      return { ...base, ...fromServer('Nieobsługiwany format zdjęcia. Użyj JPEG, PNG albo WEBP.') };
    case 'validation':
      return { ...base, ...fromServer('Serwer odrzucił zdjęcie.') };
    case 'rate_limited':
      return {
        ...base,
        text: wait ? `Za dużo skanów naraz. Spróbuj ponownie za ${wait} s.` : 'Za dużo skanów naraz. Spróbuj za chwilę.',
        raw: false,
        retryable: true,
        retryAfterSec: wait,
      };
    case 'ai_busy':
      return {
        ...base,
        text: wait ? `Model AI jest zajęty. Spróbuj ponownie za ${wait} s.` : 'Model AI jest zajęty. Spróbuj za chwilę.',
        raw: false,
        retryable: true,
        retryAfterSec: wait,
      };
    case 'ai_disabled':
      return { ...base, text: 'Analiza AI wymaga połączenia z serwerem obsługującym AI.', raw: false, disabled: true };
    case 'ai_upstream':
      return { ...base, ...fromServer('Model AI zwrócił błąd. Spróbuj ponownie.'), retryable: true };
    case 'ai_timeout':
      return { ...base, ...fromServer('Model AI nie odpowiedział na czas. Spróbuj ponownie.'), retryable: true };
    case 'timeout':
      return { ...base, text: 'Serwer nie odpowiedział na czas. Spróbuj ponownie.', raw: false, retryable: true };
    case 'network':
      return { ...base, text: 'Brak połączenia z serwerem.', raw: false, retryable: true };
    case 'no_server':
      return { ...base, text: 'Nie wybrano serwera.', raw: false };
    case 'not_found':
      return { ...base, text: 'Analiza AI wymaga połączenia z serwerem obsługującym AI.', raw: false, disabled: true };
    default:
      return { ...base, ...fromServer('Błąd serwera. Spróbuj później.'), retryable: true };
  }
}

export type CaptureErrorView = { text: string; openSettings: boolean };

/** Komunikat, gdy zdjęcie nie powstało. `null` = użytkownik anulował. */
export function captureErrorView(result: Exclude<CaptureResult, { kind: 'ok' }>): CaptureErrorView | null {
  switch (result.kind) {
    case 'cancelled':
      return null;
    case 'permission_denied':
      return result.canAskAgain
        ? { text: 'Brak dostępu do aparatu. Zezwól na aparat, żeby zrobić zdjęcie.', openSettings: false }
        : { text: 'Dostęp do aparatu jest zablokowany. Włącz go w ustawieniach telefonu.', openSettings: true };
    case 'error':
      switch (result.code) {
        case 'no_camera_app':
          return { text: 'Na telefonie nie ma aplikacji aparatu.', openSettings: false };
        case 'storage_failed':
          return { text: 'Brak miejsca na zdjęcie w telefonie.', openSettings: false };
        case 'processing_failed':
          return { text: 'Nie udało się przetworzyć zdjęcia.', openSettings: false };
        default:
          return { text: 'Nie udało się zrobić ani wybrać zdjęcia. Spróbuj ponownie.', openSettings: false };
      }
  }
}
