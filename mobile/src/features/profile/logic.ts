/** Czyste funkcje Profilu i rankingu (bez React Native, testowane w Jest). */
import { pluralPl, sameUser } from '@/features/catalog/logic';

/** Rozmiar strony historii punktów, rankingu i publicznego zapasu. */
export const PROFILE_PAGE = 20;

/** Akcje punktowane (docs/backend/domain-rules.md) → polskie nazwy. */
export const POINT_ACTION_LABELS: Record<string, string> = {
  instruction_added: 'instrukcja',
  device_added: 'urządzenie',
  item_sold: 'sprzedaż',
  component_added: 'komponent',
  listing_added: 'ogłoszenie',
  item_bought: 'zakup',
  doc_added: 'dokumentacja',
  forum_post_added: 'post',
};

export function pointActionLabel(action: string): string {
  return POINT_ACTION_LABELS[action] ?? action;
}

/** Wpis historii jak w projekcie: `+20 · instrukcja`. */
export function pointEventLine(event: { action: string; points: number }): string {
  const sign = event.points >= 0 ? '+' : '';
  return `${sign}${event.points} · ${pointActionLabel(event.action)}`;
}

/** Liczba z odstępami tysięcy jak w projekcie: `1 280`. */
export function formatNumber(value: number): string {
  const n = Math.trunc(value);
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `Poziom 04` jak w projekcie (dwie cyfry). */
export function levelLabel(level: number): string {
  return `Poziom ${level < 10 ? `0${level}` : level}`;
}

export function pointsLabel(points: number): string {
  return `${formatNumber(points)} ${pluralPl(points, 'punkt', 'punkty', 'punktów')}`;
}

/** `Poziom 04 · 1 280 punktów`. */
export function levelPointsLine(user: { level: number; points: number }): string {
  return `${levelLabel(user.level)} · ${pointsLabel(user.points)}`;
}

/**
 * Data z backendu jako `5.12.2026`. DATETIME bez strefy to UTC (jak w Społeczności).
 */
export function formatDay(value: string): string {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const d = new Date(hasZone ? value : `${value}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const month = d.getMonth() + 1;
  return `${d.getDate()}.${month < 10 ? `0${month}` : month}.${d.getFullYear()}`;
}

/** Inicjał nicka do kwadratowego awatara. */
export function initial(username: string): string {
  const first = Array.from(username.trim())[0];
  return first ? first.toLocaleUpperCase('pl') : '?';
}

/** Czy wiersz rankingu to wybrany użytkownik. */
export function isMe(entry: { username: string }, me: string | null): boolean {
  return sameUser(entry.username, me);
}
