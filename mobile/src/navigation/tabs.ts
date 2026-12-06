/** Zakładki dolnej nawigacji z projektu (kolejność jak w `#bottom-nav`; ikony w BottomBar). */
import type { Tone } from '@/theme/tones';

export type TabId = 'catalog' | 'stock' | 'market' | 'community' | 'profile';

export type TabDef = {
  id: TabId;
  label: string;
  href: '/catalog' | '/stock' | '/market' | '/community' | '/profile';
  /** Kolor aktywnej zakładki z palety. */
  tone: Tone;
};

export const TABS: readonly TabDef[] = [
  { id: 'catalog', label: 'Katalog', href: '/catalog', tone: 'accent' },
  { id: 'stock', label: 'Asortyment', href: '/stock', tone: 'green' },
  { id: 'market', label: 'Market', href: '/market', tone: 'info' },
  { id: 'community', label: 'Społeczność', href: '/community', tone: 'red' },
  { id: 'profile', label: 'Profil', href: '/profile', tone: 'text' },
];

const SEGMENT_TO_TAB = new Map<string, TabId>([
  ['catalog', 'catalog'],
  ['component', 'catalog'],
  ['device', 'catalog'],
  ['instruction', 'catalog'],
  ['stock', 'stock'],
  ['market', 'market'],
  ['listing', 'market'],
  ['community', 'community'],
  ['thread', 'community'],
  ['chat', 'community'],
  ['profile', 'profile'],
  ['leaderboard', 'profile'],
  ['person', 'profile'],
]);

/**
 * Zakładka podświetlona dla ścieżki (zarówno główne ekrany zakładek, jak i ich ekrany szczegółów).
 * Ekrany poza zakładkami (Home, skaner, czat, powiadomienia, ustawienia) zwracają `null`.
 */
export function tabForPath(pathname: string): TabId | null {
  const first = pathname.split('?')[0].split('/').filter(Boolean)[0];
  return first ? (SEGMENT_TO_TAB.get(first) ?? null) : null;
}
