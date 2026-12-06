/** Formatowanie dat, cen i odległości jak w atrapie (np. „5 gru 2026, 20:12”). */
import { parseApiDate } from '@/features/community/logic';

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '';
  const d = parseApiDate(value);
  if (!d || Number.isNaN(d.getTime())) return '';
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (!withTime) return date;
  return `${date}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatPrice(value: number): string {
  return `${value.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł`;
}

export function formatKm(km: number): string {
  if (km < 1) return '< 1 km';
  return km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

/** Odległość po powierzchni Ziemi (haversine), w km. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b[0] - a[0]);
  const dLon = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
