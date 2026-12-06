/** Zakładki dolnej nawigacji z projektu (kolejność jak w `#bottom-nav`; ikony w BottomBar). */
export type TabId = 'catalog' | 'stock' | 'market' | 'community' | 'profile';

export type TabDef = {
  id: TabId;
  label: string;
  href: '/catalog' | '/stock' | '/market' | '/community' | '/profile';
};

export const TABS: readonly TabDef[] = [
  { id: 'catalog', label: 'Katalog', href: '/catalog' },
  { id: 'stock', label: 'Zapas', href: '/stock' },
  { id: 'market', label: 'Market', href: '/market' },
  { id: 'community', label: 'Społeczność', href: '/community' },
  { id: 'profile', label: 'Profil', href: '/profile' },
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
