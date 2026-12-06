/**
 * Przeliczanie ramek `bbox` z odpowiedzi VLM na piksele widoku (dla `ScanImageOverlay`).
 *
 * `bbox` z backendu jest znormalizowany do [0..1] względem zdjęcia po `exif_transpose`
 * (`docs/vlm/api_contract.md`). Zdjęcie z modułu aparatu ma tę samą orientację w pikselach,
 * więc wystarczy uwzględnić skalowanie i wycentrowanie zdjęcia w widoku (`resizeMode="contain"`).
 */
import type { BBox } from '../camera';

export type Size = { width: number; height: number };
export type Rect = { left: number; top: number; width: number; height: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Prostokąt, który zajmuje zdjęcie wpisane w widok z zachowaniem proporcji (jak `contain`). */
export function containRect(image: Size, view: Size): Rect {
  if (image.width <= 0 || image.height <= 0 || view.width <= 0 || view.height <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const scale = Math.min(view.width / image.width, view.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { left: (view.width - width) / 2, top: (view.height - height) / 2, width, height };
}

/**
 * Ramka w pikselach widoku. Wartości spoza [0..1] są przycinane (model bywa nieprecyzyjny).
 * `null`, gdy ramka po przycięciu jest pusta.
 */
export function bboxToViewRect(bbox: BBox, imageRect: Rect): Rect | null {
  const x1 = clamp01(bbox.x);
  const y1 = clamp01(bbox.y);
  const x2 = clamp01(bbox.x + bbox.w);
  const y2 = clamp01(bbox.y + bbox.h);
  if (x2 <= x1 || y2 <= y1) return null;
  return {
    left: imageRect.left + x1 * imageRect.width,
    top: imageRect.top + y1 * imageRect.height,
    width: (x2 - x1) * imageRect.width,
    height: (y2 - y1) * imageRect.height,
  };
}

/**
 * Indeks wykrycia pod punktem dotyku (współrzędne widoku). Przy nakładających się ramkach
 * wygrywa najmniejsza, bo mały element leżący na dużym jest zwykle tym, w który celował użytkownik.
 */
export function hitTest(point: { x: number; y: number }, rects: (Rect | null)[]): number | null {
  let best: number | null = null;
  let bestArea = Infinity;
  rects.forEach((r, i) => {
    if (!r) return;
    const inside = point.x >= r.left && point.x <= r.left + r.width && point.y >= r.top && point.y <= r.top + r.height;
    const area = r.width * r.height;
    if (inside && area < bestArea) {
      best = i;
      bestArea = area;
    }
  });
  return best;
}
