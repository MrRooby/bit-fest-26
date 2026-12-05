/**
 * Obróbka zdjęcia przed zapisem i wysłaniem.
 *
 * - Dekodowanie z ograniczeniem rozmiaru (`maxWidth`/`maxHeight`): duże zdjęcia (50–200 Mpx) są
 *   zmniejszane już przy dekodowaniu, więc pełny obraz nigdy nie trafia do pamięci.
 * - Na Androidzie manipulator dekoduje przez Glide, który stosuje orientację z EXIF, więc obrót
 *   trafia w piksele. To samo robi backend (`exif_transpose`), więc `bbox` z odpowiedzi pasuje do zdjęcia.
 * - Zapis jako JPEG przez `Bitmap.compress` nie przenosi EXIF: znika GPS, model telefonu i data.
 * - Wynik jest zawsze JPEG, także dla HEIC/PNG/WEBP z galerii (backend przyjmuje tylko JPEG/PNG/WEBP).
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { JPEG_QUALITY, MAX_IMAGE_SIDE_PX } from './config';

export class ProcessingError extends Error {}

export type ProcessedImage = { uri: string; width: number; height: number };

/** Zwraca JPEG w cache aplikacji. Wywołujący przenosi go do `photoStore`. */
export async function processImage(sourceUri: string): Promise<ProcessedImage> {
  const context = ImageManipulator.manipulate(sourceUri, {
    maxWidth: MAX_IMAGE_SIDE_PX,
    maxHeight: MAX_IMAGE_SIDE_PX,
  });
  let image: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
  try {
    image = await context.renderAsync();
    const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } catch (e) {
    throw new ProcessingError(`Nie udało się przetworzyć zdjęcia: ${String(e)}`);
  } finally {
    // Zwolnienie natywnych bitmap od razu, bez czekania na GC (ważne na słabych telefonach).
    image?.release();
    context.release();
  }
}
