import {
  ITEM_KIND_OPTIONS,
  LISTING_STATUS_LABELS,
  LISTING_TYPE_LABELS,
  buildListingPayload,
  buildSoldPayload,
  buyerCandidates,
  canMarkSold,
  duckValuationEstimate,
  filterListings,
  formatCoordinates,
  formatDate,
  formatPrice,
  idParam,
  listingPriceLabel,
  listingRightColumn,
  listingStatus,
  numberToField,
  parseFaultsParam,
  parseLocation,
  splitDuckValuation,
  parsePrice,
  pickMedian,
  type ListingForm,
} from '../logic';

const form = (patch: Partial<ListingForm> = {}): ListingForm => ({
  type: 'sell',
  title: 'Zasilacz',
  description: '',
  item: null,
  price: '',
  latitude: '',
  longitude: '',
  ...patch,
});

describe('ceny', () => {
  it('formatuje złote', () => {
    expect(formatPrice(450)).toBe('450 zł');
    expect(formatPrice(4.5)).toBe('4,50 zł');
    expect(formatPrice(0)).toBe('0 zł');
  });

  it('pokazuje cenę według typu', () => {
    expect(listingPriceLabel({ type: 'sell', price: 450, sold_price: null })).toBe('450 zł');
    expect(listingPriceLabel({ type: 'sell', price: null, sold_price: null })).toBe('Sprzedam');
    expect(listingPriceLabel({ type: 'give', price: null, sold_price: null })).toBe('Oddam');
    expect(listingPriceLabel({ type: 'seek', price: null, sold_price: null })).toBe('Szukam');
    expect(listingPriceLabel({ type: 'trade', price: null, sold_price: null })).toBe('Wymienię');
    expect(listingPriceLabel({ type: 'sell', price: 450, sold_price: 400 })).toBe('400 zł');
    expect(listingPriceLabel({ type: 'give', price: null, sold_price: 0 })).toBe('0 zł');
  });

  it('wylicza prawą kolumnę i wielkie etykiety', () => {
    expect(listingRightColumn({ type: 'sell', price: 450, sold_price: null })).toEqual({
      text: '450 zł',
      isPrice: true,
      tone: 'accent',
    });
    expect(listingRightColumn({ type: 'sell', price: 450, sold_price: 400 })).toEqual({
      text: '400 zł',
      isPrice: true,
      tone: 'accent',
    });
    expect(listingRightColumn({ type: 'sell', price: null, sold_price: null })).toEqual({
      text: 'Sprzedam',
      isPrice: false,
      tone: 'accent',
    });
    expect(listingRightColumn({ type: 'give', price: null, sold_price: null })).toEqual({
      text: 'Oddam',
      isPrice: false,
      tone: 'green',
    });
    expect(listingRightColumn({ type: 'seek', price: null, sold_price: null })).toEqual({
      text: 'Szukam',
      isPrice: false,
      tone: 'info',
    });
    expect(listingRightColumn({ type: 'trade', price: null, sold_price: null })).toEqual({
      text: 'Wymienię',
      isPrice: false,
      tone: 'red',
    });
    expect(LISTING_TYPE_LABELS).toEqual({
      give: 'Oddam',
      seek: 'Szukam',
      sell: 'Sprzedam',
      trade: 'Wymienię',
    });
    expect(ITEM_KIND_OPTIONS).toEqual([
      { value: 'all', label: 'Wszystkie' },
      { value: 'component', label: 'Komponent' },
      { value: 'device', label: 'Urządzenie' },
    ]);
    expect(LISTING_STATUS_LABELS).toEqual({
      active: 'Aktywne',
      sold: 'Sprzedane',
      given: 'Oddane',
      closed: 'Zamknięte',
    });
  });

  it('czyta cenę z przecinkiem i odrzuca błędną', () => {
    expect(parsePrice('12,50')).toEqual({ value: 12.5, error: null });
    expect(parsePrice(' ')).toEqual({ value: null, error: null });
    expect(parsePrice('-3').error).not.toBeNull();
    expect(parsePrice('1.234').error).not.toBeNull();
    expect(parsePrice('100000000').error).not.toBeNull();
  });

  it('wybiera medianę z miesiąca, potem z całości', () => {
    const p = (median_price: number | null) => ({ median_price, sales_count: 1, computed_at: '' });
    expect(pickMedian({ week: p(4.5), month: p(5), all: p(6) })).toBe(5);
    expect(pickMedian({ week: p(4.5), month: p(null), all: p(6) })).toBe(6);
    expect(pickMedian({ week: null, month: null, all: null })).toBeNull();
    expect(pickMedian(null)).toBeNull();
  });
});

describe('stan ogłoszenia', () => {
  it('rozpoznaje sprzedane, oddane i zamknięte', () => {
    expect(listingStatus({ type: 'sell', is_active: true, sold_at: null })).toBe('active');
    expect(listingStatus({ type: 'sell', is_active: false, sold_at: '2026-12-01' })).toBe('sold');
    expect(listingStatus({ type: 'give', is_active: false, sold_at: '2026-12-01' })).toBe('given');
    expect(listingStatus({ type: 'trade', is_active: false, sold_at: null })).toBe('closed');
  });

  it('pozwala oznaczyć jako sprzedane tylko aktywne sell i give', () => {
    expect(canMarkSold({ type: 'sell', is_active: true, sold_at: null })).toBe(true);
    expect(canMarkSold({ type: 'give', is_active: true, sold_at: null })).toBe(true);
    expect(canMarkSold({ type: 'seek', is_active: true, sold_at: null })).toBe(false);
    expect(canMarkSold({ type: 'trade', is_active: true, sold_at: null })).toBe(false);
    expect(canMarkSold({ type: 'sell', is_active: false, sold_at: null })).toBe(false);
  });
});

describe('filtry listy', () => {
  const listings = [
    { id: 1, type: 'sell' as const, component_id: 1, device_id: null },
    { id: 2, type: 'give' as const, component_id: null, device_id: 3 },
    { id: 3, type: 'sell' as const, component_id: null, device_id: null },
  ];

  it('filtruje po typie i rodzaju przedmiotu', () => {
    expect(filterListings(listings, 'all', 'all').map((l) => l.id)).toEqual([1, 2, 3]);
    expect(filterListings(listings, 'sell', 'all').map((l) => l.id)).toEqual([1, 3]);
    expect(filterListings(listings, 'all', 'component').map((l) => l.id)).toEqual([1]);
    expect(filterListings(listings, 'all', 'device').map((l) => l.id)).toEqual([2]);
    expect(filterListings(listings, 'give', 'component')).toEqual([]);
  });

  it('formatuje datę', () => {
    expect(formatDate('2026-12-02T20:03:49')).toBe('2.12.2026');
    expect(formatDate(null)).toBe('');
  });

  it('skraca współrzędne', () => {
    expect(formatCoordinates(50.2649, 19.0238)).toBe('50.2649, 19.0238');
    expect(formatCoordinates(54.35203, 18.64664)).toBe('54.352, 18.6466');
  });
});

describe('formularz ogłoszenia', () => {
  it('wymaga tytułu', () => {
    const result = buildListingPayload(form({ title: '  ' }));
    expect(result.errors?.title).toBeDefined();
  });

  it('wysyła cenę tylko dla sprzedam', () => {
    const sell = buildListingPayload(form({ price: '450' }));
    expect(sell.payload?.price).toBe(450);
    const give = buildListingPayload(form({ type: 'give', price: '450' }));
    expect(give.payload?.price).toBeNull();
  });

  it('ustawia id komponentu albo urządzenia', () => {
    const c = buildListingPayload(form({ item: { kind: 'component', id: 7, name: 'x' } }));
    expect(c.payload).toMatchObject({ component_id: 7, device_id: null });
    const d = buildListingPayload(form({ item: { kind: 'device', id: 9, name: 'y' } }));
    expect(d.payload).toMatchObject({ component_id: null, device_id: 9 });
  });

  it('wymaga obu współrzędnych i zaokrągla do 6 miejsc', () => {
    expect(parseLocation('50,1', '').errors.longitude).toBeDefined();
    expect(parseLocation('', '19').errors.latitude).toBeDefined();
    expect(parseLocation('95', '19').errors.latitude).toBeDefined();
    expect(parseLocation('abc', '19').errors.latitude).toBeDefined();
    expect(parseLocation('50.12345678', '19.1')).toEqual({ latitude: 50.123457, longitude: 19.1, errors: {} });
    expect(parseLocation('', '')).toEqual({ latitude: null, longitude: null, errors: {} });
  });

  it('pusty opis wysyła jako null', () => {
    expect(buildListingPayload(form({ description: '  ' })).payload?.description).toBeNull();
  });

  it('zamienia liczby na pola formularza', () => {
    expect(numberToField(12.5)).toBe('12,5');
    expect(numberToField(null)).toBe('');
  });
});

describe('parametry trasy', () => {
  it('czyta id i usterki', () => {
    expect(idParam('12')).toBe(12);
    expect(idParam(['3', '4'])).toBe(3);
    expect(idParam('0')).toBeNull();
    expect(idParam('abc')).toBeNull();
    expect(idParam(undefined)).toBeNull();
    expect(parseFaultsParam('zbity ekran\n\n brak baterii ')).toEqual(['zbity ekran', 'brak baterii']);
    expect(parseFaultsParam(undefined)).toEqual([]);
  });
});

describe('sprzedaż i oddanie', () => {
  it('wymaga ceny dla sprzedam i kupującego', () => {
    expect(buildSoldPayload('sell', '', 'ala').error).toBe('Podaj cenę sprzedaży.');
    expect(buildSoldPayload('sell', '40', null).error).toBe('Wybierz kupującego.');
    expect(buildSoldPayload('sell', '40,5', 'ala').payload).toEqual({ buyer_username: 'ala', sold_price: 40.5 });
  });

  it('oddanie zawsze z ceną 0', () => {
    expect(buildSoldPayload('give', '99', 'ala').payload).toEqual({ buyer_username: 'ala', sold_price: 0 });
    expect(buildSoldPayload('give', '', null).error).toBe('Wybierz osobę, która odebrała.');
  });

  it('odrzuca szukam i wymienię', () => {
    expect(buildSoldPayload('seek', '1', 'ala').payload).toBeNull();
    expect(buildSoldPayload('trade', '1', 'ala').payload).toBeNull();
  });

  it('lista kupujących bez siebie, z rozmówcami na początku', () => {
    expect(buyerCandidates(['ala', 'bob', 'me', 'cezary'], '', 'me', ['cezary'])).toEqual(['cezary', 'ala', 'bob']);
    expect(buyerCandidates(['ala', 'Bob'], 'bo', null)).toEqual(['Bob']);
  });
});

describe('splitDuckValuation', () => {
  const description = [
    'Automatyczna wycena AI Kaczki.',
    'Wykryte komponenty: Karta GPU Dual-Fan (~280 zł), RAM DDR4 2x8 GB (~110 zł), Kabel SATA (~15 zł).',
    'Wszystkie 3 podzespoły z wgranego zdjęcia zostały wycenione i spakowanych do worka.',
  ].join('\n');

  it('wyciąga listę komponentów z cenami i podsumowanie, a resztę opisu zostawia', () => {
    const { valuation, rest } = splitDuckValuation(`${description}\nStan dobry.`);
    expect(valuation?.items).toEqual([
      { name: 'Karta GPU Dual-Fan', price: '~280 zł' },
      { name: 'RAM DDR4 2x8 GB', price: '~110 zł' },
      { name: 'Kabel SATA', price: '~15 zł' },
    ]);
    expect(valuation?.summary).toBe('Wszystkie 3 podzespoły z wgranego zdjęcia zostały wycenione i spakowanych do worka.');
    expect(rest).toBe('Stan dobry.');
  });

  it('bez fragmentu z worka zwraca null i cały opis', () => {
    expect(splitDuckValuation('Zwykły opis.')).toEqual({ valuation: null, rest: 'Zwykły opis.' });
    expect(splitDuckValuation(null)).toEqual({ valuation: null, rest: '' });
  });

  it('sumuje szacowaną wartość wyceny AI Kaczki', () => {
    expect(duckValuationEstimate(description)).toBe(405);
    expect(duckValuationEstimate('Zwykły opis.')).toBeNull();
    expect(duckValuationEstimate(null)).toBeNull();
  });
});
