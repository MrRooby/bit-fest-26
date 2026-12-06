/** Czyste funkcje zapasu: nazwy, liczniki, paginacja, klucze zapytań. Bez React Native. */
import type { Href } from 'expo-router';

import type { Page } from '@/api/types';

import type {
  BuildableInstruction,
  CatalogComponent,
  CatalogDevice,
  Holder,
  InventoryFilters,
  InventoryItem,
  InventoryItemPatch,
  ItemKind,
  MissingListing,
  PickedItem,
} from './types';

/** Klucze zapytań; wszystkie zaczynają się od `stock`, więc `['stock']` unieważnia całość. */
export const stockKeys = {
  all: ['stock'] as const,
  inventory: (user: string | null, filters?: InventoryFilters) => {
    const kind = filters?.kind ?? '';
    const group = filters?.group?.trim() ?? '';
    const category = filters?.category?.trim() ?? '';
    const q = filters?.q?.trim() ?? '';
    return kind || group || category || q
      ? (['stock', 'inventory', user, { kind, group, category, q }] as const)
      : (['stock', 'inventory', user] as const);
  },
  item: (user: string | null, id: number) => ['stock', 'item', user, id] as const,
  buildable: (user: string | null) => ['stock', 'buildable', user] as const,
  missing: (user: string | null, instructionId: number) => ['stock', 'missing', user, instructionId] as const,
  picker: (kind: ItemKind, query: string) => ['stock', 'picker', kind, query] as const,
  device: (id: number) => ['stock', 'device', id] as const,
  component: (id: number) => ['stock', 'component', id] as const,
};

/** Czy dwa klucze zapytań są równe (płytko, element po elemencie). */
export function isSameKey(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((part, index) => part === b[index]);
}

/** Rozmiar strony list zapasu (backend: domyślnie 50, najwyżej 200). */
export const PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** Offset następnej strony albo `undefined`, gdy to ostatnia. */
export function nextOffset<T>(page: Page<T>): number | undefined {
  const next = page.offset + page.items.length;
  return page.items.length > 0 && next < page.total ? next : undefined;
}

/** Nazwa pozycji zapasu do nagłówka i karty. */
export function itemTitle(item: Pick<InventoryItem, 'component' | 'device' | 'id'>): string {
  if (item.component) return `${item.component.part_number} · ${item.component.name}`;
  if (item.device) return `${item.device.manufacturer} ${item.device.model}`;
  return `#${item.id}`;
}

/** Ścieżka do przedmiotu w katalogu albo `null`. */
export function itemHref(item: Pick<InventoryItem, 'component' | 'device'>): Href | null {
  if (item.component) return `/component/${item.component.id}`;
  if (item.device) return `/device/${item.device.id}`;
  return null;
}

export function itemKind(item: Pick<InventoryItem, 'component' | 'device'>): ItemKind | null {
  if (item.component) return 'component';
  if (item.device) return 'device';
  return null;
}

/** Wiersz liczby sztuk na karcie zapasu: „Ilość: 3”. */
export function itemCounts(item: Pick<InventoryItem, 'quantity'>): string {
  return `Ilość: ${item.quantity}`;
}

/** Odmiana liczby usterek: „1 usterka”, „2 usterki”, „5 usterek”. */
export function faultsLabel(n: number): string {
  if (n === 1) return '1 usterka';
  const tens = n % 100;
  const ones = n % 10;
  return `${n} ${ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'usterki' : 'usterek'}`;
}

/** Parametry dla ekranu wystawiania ogłoszenia (`/listing/edit`) z pozycji zapasu. */
export function sellParams(item: Pick<InventoryItem, 'component' | 'device' | 'id'>): {
  type: 'sell';
  title: string;
  component_id?: string;
  device_id?: string;
} {
  return {
    type: 'sell',
    title: itemTitle(item),
    ...(item.component
      ? { component_id: String(item.component.id) }
      : item.device
        ? { device_id: String(item.device.id) }
        : {}),
  };
}

/** Ilość wpisana przez użytkownika: liczba całkowita od 1, inaczej `null`. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}

/** Zmiana ilości przyciskami −/+ (nie mniej niż 1). */
export function stepQuantity(current: number, delta: number): number {
  return Math.max(1, current + delta);
}

/** Zmienia pozycję na wszystkich stronach listy (optymistyczna zmiana przed odpowiedzią serwera). */
export function patchItemInPages(
  pages: Page<InventoryItem>[],
  id: number,
  patch: InventoryItemPatch,
): Page<InventoryItem>[] {
  return pages.map((page) => ({
    ...page,
    items: page.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  }));
}

/** Szuka pozycji na pobranych stronach listy. */
export function findItemInPages(pages: Page<InventoryItem>[] | undefined, id: number): InventoryItem | undefined {
  if (!pages) return undefined;
  for (const page of pages) {
    const found = page.items.find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

export type BuildableStatus = { complete: boolean; missing: number; label: string };

/** „3 z 4” i liczba brakujących komponentów instrukcji. */
export function buildableStatus(b: Pick<BuildableInstruction, 'owned_count' | 'required_count'>): BuildableStatus {
  const missing = Math.max(0, b.required_count - b.owned_count);
  return { complete: missing === 0, missing, label: `${b.owned_count} z ${b.required_count}` };
}

export const LISTING_TYPE_LABELS: Record<string, string> = {
  give: 'Oddam',
  seek: 'Szukam',
  sell: 'Sprzedam',
  trade: 'Wymienię',
};

export function listingTypeLabel(type: string): string {
  return LISTING_TYPE_LABELS[type] ?? type;
}

/** Cena z backendu (napis albo liczba) jako „12,50 zł”; `null` bez ceny. */
export function formatPrice(price: MissingListing['price']): string | null {
  if (price === null || price === undefined || price === '') return null;
  const value = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(value)) return null;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
  return `${text} zł`;
}

/** Urządzenie, w którym ktoś ma brakujący komponent, albo `null`. */
export function holderDevice(holder: Holder): string | null {
  return holder.device ? `${holder.device.manufacturer} ${holder.device.model}` : null;
}

export function pickedFromComponent(c: CatalogComponent): PickedItem {
  return {
    kind: 'component',
    id: c.id,
    title: `${c.part_number} · ${c.name}`,
    meta: [c.manufacturer, c.category].filter(Boolean).join(' · ') || null,
  };
}

export function pickedFromDevice(d: CatalogDevice): PickedItem {
  return {
    kind: 'device',
    id: d.id,
    title: `${d.manufacturer} ${d.model}`,
    meta: d.category || null,
  };
}

/** Ciało `POST /api/inventory` dla wybranego przedmiotu. */
export function createBody(picked: Pick<PickedItem, 'kind' | 'id'>, quantity: number, isPublic: boolean) {
  return picked.kind === 'component'
    ? { component_id: picked.id, quantity, is_public: isPublic }
    : { device_id: picked.id, quantity, is_public: isPublic };
}
