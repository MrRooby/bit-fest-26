import type { Page } from '@/api/types';

import {
  buildableStatus,
  createBody,
  faultsLabel,
  findItemInPages,
  formatPrice,
  holderDevice,
  isSameKey,
  itemCounts,
  itemHref,
  itemKind,
  itemTitle,
  listingTypeLabel,
  nextOffset,
  parseQuantity,
  patchItemInPages,
  pickedFromComponent,
  pickedFromDevice,
  sellParams,
  stepQuantity,
  stockKeys,
} from '../logic';
import type { InventoryItem } from '../types';

function item(id: number, overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id,
    component: { id: 32, part_number: 'NE555', name: 'Timer 555' },
    device: null,
    quantity: 3,
    is_public: true,
    faults: [],
    created_at: '2026-12-05T20:03:49',
    updated_at: '2026-12-05T20:03:49',
    ...overrides,
  };
}

const device = { id: 19, manufacturer: 'TP-Link', model: 'TL-WR841N v9' };

function page<T>(items: T[], total: number, offset = 0): Page<T> {
  return { items, total, limit: 50, offset };
}

describe('nazwy i ścieżki pozycji', () => {
  it('komponent: oznaczenie i nazwa, link do komponentu', () => {
    expect(itemTitle(item(1))).toBe('NE555 · Timer 555');
    expect(itemHref(item(1))).toBe('/component/32');
    expect(itemKind(item(1))).toBe('component');
  });

  it('urządzenie: producent i model, link do urządzenia', () => {
    const d = item(2, { component: null, device });
    expect(itemTitle(d)).toBe('TP-Link TL-WR841N v9');
    expect(itemHref(d)).toBe('/device/19');
    expect(itemKind(d)).toBe('device');
  });

  it('bez przedmiotu: numer pozycji i brak linku', () => {
    const empty = item(7, { component: null, device: null });
    expect(itemTitle(empty)).toBe('#7');
    expect(itemHref(empty)).toBeNull();
    expect(itemKind(empty)).toBeNull();
  });

  it('wiersz ilości bez usterek', () => {
    const faults = [
      { id: 1, inventory_item_id: 1, listing_id: null, component_id: null, description: 'x', created_at: '' },
    ];
    expect(itemCounts(item(1, { quantity: 1, faults }))).toBe('Ilość: 1');
    expect(itemCounts(item(1, { quantity: 5, faults: [] }))).toBe('Ilość: 5');
  });

  it('odmiana etykiety usterek', () => {
    expect(faultsLabel(1)).toBe('1 usterka');
    expect(faultsLabel(2)).toBe('2 usterki');
    expect(faultsLabel(4)).toBe('4 usterki');
    expect(faultsLabel(5)).toBe('5 usterek');
    expect(faultsLabel(12)).toBe('12 usterek');
    expect(faultsLabel(22)).toBe('22 usterki');
  });

  it('parametry wystawienia ogłoszenia dla komponentu i urządzenia', () => {
    expect(sellParams(item(1))).toEqual({
      type: 'sell',
      title: 'NE555 · Timer 555',
      component_id: '32',
    });
    expect(sellParams(item(2, { component: null, device }))).toEqual({
      type: 'sell',
      title: 'TP-Link TL-WR841N v9',
      device_id: '19',
    });
  });
});

describe('ilość', () => {
  it('przyjmuje liczby całkowite od 1', () => {
    expect(parseQuantity('3')).toBe(3);
    expect(parseQuantity(' 12 ')).toBe(12);
  });

  it('odrzuca zero, puste, ułamki i tekst', () => {
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('1.5')).toBeNull();
    expect(parseQuantity('-2')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });

  it('przyciski nie schodzą poniżej 1', () => {
    expect(stepQuantity(1, -1)).toBe(1);
    expect(stepQuantity(2, -1)).toBe(1);
    expect(stepQuantity(2, 1)).toBe(3);
  });
});

describe('strony list', () => {
  it('następny offset tylko, gdy są dalsze wiersze', () => {
    expect(nextOffset(page([1, 2], 5))).toBe(2);
    expect(nextOffset(page([3, 4, 5], 5, 2))).toBeUndefined();
    expect(nextOffset(page([], 5, 10))).toBeUndefined();
  });

  it('zmienia tylko wskazaną pozycję i nie mutuje danych', () => {
    const pages = [page([item(1), item(2)], 3), page([item(3)], 3, 2)];
    const changed = patchItemInPages(pages, 3, { is_public: false });
    expect(changed[1].items[0].is_public).toBe(false);
    expect(changed[0].items.every((i) => i.is_public)).toBe(true);
    expect(pages[1].items[0].is_public).toBe(true);
  });

  it('znajduje pozycję na dowolnej stronie', () => {
    const pages = [page([item(1)], 2), page([item(2)], 2, 1)];
    expect(findItemInPages(pages, 2)?.id).toBe(2);
    expect(findItemInPages(pages, 9)).toBeUndefined();
    expect(findItemInPages(undefined, 1)).toBeUndefined();
  });
});

describe('co mogę zrobić', () => {
  it('komplet części', () => {
    expect(buildableStatus({ owned_count: 2, required_count: 2 })).toEqual({ complete: true, missing: 0, label: '2 z 2' });
  });

  it('niepełna instrukcja', () => {
    expect(buildableStatus({ owned_count: 1, required_count: 3 })).toEqual({ complete: false, missing: 2, label: '1 z 3' });
  });
});

describe('braki: ogłoszenia i osoby', () => {
  it('typy ogłoszeń po polsku, nieznany bez zmian', () => {
    expect(listingTypeLabel('give')).toBe('Oddam');
    expect(listingTypeLabel('trade')).toBe('Wymienię');
    expect(listingTypeLabel('other')).toBe('other');
  });

  it('cena z napisu dziesiętnego backendu', () => {
    expect(formatPrice('25.00')).toBe('25 zł');
    expect(formatPrice('12.5')).toBe('12,50 zł');
    expect(formatPrice(7)).toBe('7 zł');
    expect(formatPrice(null)).toBeNull();
    expect(formatPrice('x')).toBeNull();
  });

  it('urządzenie osoby, która ma komponent', () => {
    expect(holderDevice({ username: 'a', quantity: 1, device })).toBe('TP-Link TL-WR841N v9');
    expect(holderDevice({ username: 'a', quantity: 1, device: null })).toBeNull();
  });
});

describe('wybierak i dodawanie', () => {
  it('komponent i urządzenie z katalogu', () => {
    expect(
      pickedFromComponent({ id: 32, part_number: 'NE555', name: 'Timer 555', manufacturer: 'TI', category: null }),
    ).toEqual({ kind: 'component', id: 32, title: 'NE555 · Timer 555', meta: 'TI' });
    expect(pickedFromDevice({ ...device, category: 'router' })).toEqual({
      kind: 'device',
      id: 19,
      title: 'TP-Link TL-WR841N v9',
      meta: 'router',
    });
  });

  it('ciało POST z dokładnie jednym id', () => {
    expect(createBody({ kind: 'component', id: 32 }, 2, true)).toEqual({ component_id: 32, quantity: 2, is_public: true });
    expect(createBody({ kind: 'device', id: 19 }, 1, false)).toEqual({ device_id: 19, quantity: 1, is_public: false });
  });
});

describe('klucze zapytań', () => {
  it('wszystkie zaczynają się od stock', () => {
    expect(stockKeys.inventory('mrrooby')).toEqual(['stock', 'inventory', 'mrrooby']);
    expect(stockKeys.inventory('mrrooby', { kind: 'device', q: 'korg' })).toEqual([
      'stock',
      'inventory',
      'mrrooby',
      { kind: 'device', group: '', category: '', q: 'korg' },
    ]);
    expect(stockKeys.item('mrrooby', 5)).toEqual(['stock', 'item', 'mrrooby', 5]);
    expect(stockKeys.missing(null, 9)[0]).toBe('stock');
  });

  it('porównanie kluczy', () => {
    expect(isSameKey(stockKeys.item('a', 1), ['stock', 'item', 'a', 1])).toBe(true);
    expect(isSameKey(stockKeys.item('a', 1), stockKeys.item('a', 2))).toBe(false);
    expect(isSameKey(['stock'], stockKeys.item('a', 1))).toBe(false);
  });
});
