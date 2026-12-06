/** Zakładki dolnej nawigacji z projektu (zgodne z panelem bocznym PC; ikony w tabIcons). */
import type { Tone } from '@/theme/tones';

export type TabId = 'market' | 'stock' | 'crafting' | 'catalog' | 'forum';

export type TabDef = {
  id: TabId;
  label: string;
  href: '/market' | '/stock' | '/crafting' | '/catalog' | '/forum';
  /** Kolor aktywnej zakładki z palety. */
  tone: Tone;
};

export const TABS: readonly TabDef[] = [
  { id: 'market', label: 'Market', href: '/market', tone: 'info' },
  { id: 'stock', label: 'Inventory', href: '/stock', tone: 'green' },
  { id: 'crafting', label: 'Crafting', href: '/crafting', tone: 'text' },
  { id: 'catalog', label: 'Katalog', href: '/catalog', tone: 'accent' },
  { id: 'forum', label: 'Forum', href: '/forum', tone: 'red' },
];

const SEGMENT_TO_TAB = new Map<string, TabId>([
  ['market', 'market'],
  ['listing', 'market'],
  ['conversations', 'market'],
  ['stock', 'stock'],
  ['crafting', 'crafting'],
  ['instruction', 'crafting'],
  ['catalog', 'catalog'],
  ['component', 'catalog'],
  ['device', 'catalog'],
  ['forum', 'forum'],
  ['community', 'forum'],
  ['thread', 'forum'],
  ['chat', 'forum'],
]);

/**
 * Zakładka podświetlona dla ścieżki (zarówno główne ekrany zakładek, jak i ich ekrany szczegółów).
 * Ekrany poza zakładkami (Home, skaner, czat, powiadomienia, ustawienia) zwracają `null`.
 */
export function tabForPath(pathname: string): TabId | null {
  const first = pathname.split('?')[0].split('/').filter(Boolean)[0];
  return first ? (SEGMENT_TO_TAB.get(first) ?? null) : null;
}
