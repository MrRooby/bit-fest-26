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

export const DEFAULT_TAB: TabId = 'catalog';

/**
 * Zakładka podświetlona dla ścieżki. Jak w projekcie: zakładka zmienia się tylko przy wejściu
 * na jej ekran główny; pozostałe ekrany (Home, szczegóły, ustawienia) zostawiają poprzednią.
 */
export function tabForPath(pathname: string, previous: TabId): TabId {
  const first = pathname.split('/').filter(Boolean)[0];
  const tab = TABS.find((t) => t.id === first);
  return tab ? tab.id : previous;
}
