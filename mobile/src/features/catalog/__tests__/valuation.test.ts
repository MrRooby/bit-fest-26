import { estimateCatalogPrice, resolveCatalogPrice } from '../valuation';

describe('estimateCatalogPrice', () => {
  it('zwraca deterministyczną dodatnią cenę w widełkach kategorii', () => {
    const a = estimateCatalogPrice('component', 12, 'rezystor', 'R 10k');
    const b = estimateCatalogPrice('component', 12, 'rezystor', 'R 10k');
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(2);
    expect(a).toBeLessThanOrEqual(15);

    const dev = estimateCatalogPrice('device', 4, 'laptop', 'ThinkPad T480');
    expect(dev).toBeGreaterThanOrEqual(180);
    expect(dev).toBeLessThanOrEqual(650);
  });
});

describe('resolveCatalogPrice', () => {
  it('zwraca realną medianę przy aktywnym ogłoszeniu sell', () => {
    const res = resolveCatalogPrice({
      type: 'component',
      id: 7,
      category: 'mikrokontroler',
      name: 'ESP32',
      medianPrice: '34.50',
      hasFreeListing: true,
      activeListingType: 'sell',
    });
    expect(res).toEqual({
      kind: 'real',
      amount: 34.5,
      label: '34,50 zł',
      translatable: false,
    });
  });

  it('zwraca wycenę szacunkową dla aktywnego sell bez realnej mediany', () => {
    const res = resolveCatalogPrice({
      type: 'component',
      id: 7,
      category: 'mikrokontroler',
      name: 'ESP32',
      medianPrice: null,
      activeListingType: 'sell',
    });
    expect(res.kind).toBe('estimated');
    expect(res.amount).toBeGreaterThanOrEqual(12);
    expect(res.amount).toBeLessThanOrEqual(65);
    expect(res.label).toBe(`~${res.amount} zł`);
    expect(res.translatable).toBe(false);
  });

  it.each([
    { activeListingType: 'give' as const, label: 'Oddam' },
    { activeListingType: 'seek' as const, label: 'Szukam' },
    { activeListingType: 'trade' as const, label: 'Wymienię' },
  ])('zwraca ofertę $activeListingType z etykietą i wyceną w tle', ({ activeListingType, label }) => {
    const res = resolveCatalogPrice({
      type: 'device',
      id: 9,
      category: 'router',
      name: 'TP-Link',
      medianPrice: null,
      activeListingType,
    });
    expect(res.kind).toBe('offer');
    expect(res.offerType).toBe(activeListingType);
    expect(res.label).toBe(label);
    expect(res.translatable).toBe(true);
    expect(res.amount).toBeGreaterThanOrEqual(70);
    expect(res.amount).toBeLessThanOrEqual(280);
  });

  it('zwraca realną medianę gdy brak aktywnego typu ogłoszenia', () => {
    const res = resolveCatalogPrice({
      type: 'component',
      id: 7,
      category: 'mikrokontroler',
      name: 'ESP32',
      medianPrice: 42,
      hasFreeListing: true,
      activeListingType: null,
    });
    expect(res).toEqual({
      kind: 'real',
      amount: 42,
      label: '42 zł',
      translatable: false,
    });
  });

  it('zwraca Oddam przy hasFreeListing bez mediany i bez activeListingType', () => {
    const res = resolveCatalogPrice({
      type: 'device',
      id: 9,
      category: 'router',
      name: 'TP-Link',
      medianPrice: null,
      hasFreeListing: true,
    });
    expect(res.kind).toBe('offer');
    expect(res.offerType).toBe('give');
    expect(res.label).toBe('Oddam');
    expect(res.translatable).toBe(true);
    expect(res.amount).toBeGreaterThanOrEqual(70);
    expect(res.amount).toBeLessThanOrEqual(280);
  });

  it('wylicza wycenę szacunkową dla pozycji bez ofert i bez mediany', () => {
    const res = resolveCatalogPrice({
      type: 'device',
      id: 15,
      category: 'router',
      name: 'MikroTik',
      medianPrice: null,
      hasFreeListing: false,
      activeListingType: null,
    });
    expect(res.kind).toBe('estimated');
    expect(res.amount).toBeGreaterThanOrEqual(70);
    expect(res.amount).toBeLessThanOrEqual(280);
    expect(res.label).toBe(`~${res.amount} zł`);
    expect(res.translatable).toBe(false);
  });
});
