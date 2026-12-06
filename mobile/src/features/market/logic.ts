/**
 * Czysta logika Marketu (bez komponentów RN i ikon, żeby dało się ją testować w Jest):
 * etykiety typów, ceny, filtry listy, walidacja formularza ogłoszenia i sprzedaży.
 * Reguły z docs/backend/domain-rules.md (sekcja „Ogłoszenia”).
 */
import type { Tone } from '@/theme/tones';
import type { CatalogComponent, CatalogDevice, CatalogKind, Listing, ListingPayload, ListingType, Medians } from './types';

/** Typy ogłoszeń w UI. */
export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  give: 'Oddam',
  seek: 'Szukam',
  sell: 'Sprzedam',
  trade: 'Wymienię',
};

/** Kolor typu ogłoszenia z palety: sprzedam akcent, oddam zielony, szukam czwarty kolor, wymienię czerwony. */
export const LISTING_TYPE_TONES: Record<ListingType, Tone> = {
  sell: 'accent',
  give: 'green',
  seek: 'info',
  trade: 'red',
};

/** Kolejność w menu filtra na liście (jak `.market-options` w projekcie). */
export const FILTER_TYPES: readonly ListingType[] = ['seek', 'give', 'sell', 'trade'];

/** Kolejność w polu „Typ” formularza (jak `formPage()` w projekcie). */
export const FORM_TYPES: readonly ListingType[] = ['sell', 'give', 'seek', 'trade'];

export type TypeFilter = ListingType | 'all';
export type ItemKindFilter = 'all' | CatalogKind;

export const ITEM_KIND_OPTIONS: readonly { value: ItemKindFilter; label: string }[] = [
  { value: 'all', label: 'Wszystkie' },
  { value: 'component', label: 'Komponent' },
  { value: 'device', label: 'Urządzenie' },
];

export function isListingType(value: unknown): value is ListingType {
  return value === 'give' || value === 'seek' || value === 'sell' || value === 'trade';
}

/** `450 zł`, `4,50 zł`. */
export function formatPrice(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace('.', ',');
  return `${text} zł`;
}

/**
 * Prawa kolumna karty ogłoszenia: cena faktyczna/ofertowa albo etykieta typu w jego tonie.
 */
export function listingRightColumn(listing: Pick<Listing, 'type' | 'price' | 'sold_price'>): {
  text: string;
  isPrice: boolean;
  tone: Tone;
} {
  if (listing.sold_price != null) {
    return { text: formatPrice(listing.sold_price), isPrice: true, tone: 'accent' };
  }
  if (listing.type === 'sell' && listing.price != null) {
    return { text: formatPrice(listing.price), isPrice: true, tone: 'accent' };
  }
  return {
    text: LISTING_TYPE_LABELS[listing.type],
    isPrice: false,
    tone: LISTING_TYPE_TONES[listing.type],
  };
}

/**
 * Cena lub typ ogłoszenia: cena sprzedaży/ofertowa dla `sell` z ceną, w przeciwnym razie etykieta typu.
 * Sprzedane ogłoszenie pokazuje cenę faktyczną.
 */
export function listingPriceLabel(listing: Pick<Listing, 'type' | 'price' | 'sold_price'>): string {
  return listingRightColumn(listing).text;
}

/** Stan ogłoszenia do znacznika: aktywne, sprzedane, oddane albo zamknięte. */
export type ListingStatus = 'active' | 'sold' | 'given' | 'closed';

export function listingStatus(listing: Pick<Listing, 'type' | 'is_active' | 'sold_at'>): ListingStatus {
  if (listing.sold_at) return listing.type === 'give' ? 'given' : 'sold';
  return listing.is_active ? 'active' : 'closed';
}

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  active: 'Aktywne',
  sold: 'Sprzedane',
  given: 'Oddane',
  closed: 'Zamknięte',
};

/** Czy autor może oznaczyć ogłoszenie jako sprzedane/oddane (`/sold` tylko dla sell i give). */
export function canMarkSold(listing: Pick<Listing, 'type' | 'is_active' | 'sold_at'>): boolean {
  return (listing.type === 'sell' || listing.type === 'give') && listing.is_active && !listing.sold_at;
}

export function soldActionLabel(type: ListingType): string {
  return type === 'give' ? 'Oznacz jako oddane' : 'Oznacz jako sprzedane';
}

/** Filtr rodzaju przedmiotu (backend nie ma takiego parametru, więc po stronie aplikacji). */
export function matchesItemKind(listing: Pick<Listing, 'component_id' | 'device_id'>, kind: ItemKindFilter): boolean {
  if (kind === 'component') return listing.component_id != null;
  if (kind === 'device') return listing.device_id != null;
  return true;
}

export function filterListings<T extends Pick<Listing, 'type' | 'component_id' | 'device_id'>>(
  listings: readonly T[],
  type: TypeFilter,
  kind: ItemKindFilter,
): T[] {
  return listings.filter((l) => (type === 'all' || l.type === type) && matchesItemKind(l, kind));
}

export function hasLocation(listing: Pick<Listing, 'latitude' | 'longitude'>): boolean {
  return listing.latitude != null && listing.longitude != null;
}

/** `50.264900, 19.023800` → `50.2649, 19.0238`. */
export function formatCoordinates(latitude: number, longitude: number): string {
  const short = (n: number) => String(Math.round(n * 10_000) / 10_000);
  return `${short(latitude)}, ${short(longitude)}`;
}

/** Mediana do porównania: najpierw z miesiąca, potem z całości, potem z tygodnia. */
export function pickMedian(medians: Medians | null | undefined): number | null {
  if (!medians) return null;
  for (const period of [medians.month, medians.all, medians.week]) {
    if (period && period.median_price != null) return period.median_price;
  }
  return null;
}

export function medianLabel(medians: Medians | null | undefined): string {
  const median = pickMedian(medians);
  return median == null ? '—' : formatPrice(median);
}

/** Nazwa przedmiotu z katalogu jak w `ItemRef` backendu. */
export function componentName(c: Pick<CatalogComponent, 'part_number' | 'name'>): string {
  return `${c.part_number} – ${c.name}`;
}

export function deviceName(d: Pick<CatalogDevice, 'manufacturer' | 'model'>): string {
  return `${d.manufacturer} ${d.model}`;
}

// ---------- Formularz ogłoszenia ----------

export type ListingForm = {
  type: ListingType;
  title: string;
  description: string;
  item: { kind: CatalogKind; id: number; name: string } | null;
  price: string;
  latitude: string;
  longitude: string;
};

export type ListingFormErrors = Partial<Record<'title' | 'price' | 'latitude' | 'longitude', string>>;

export const TITLE_MAX = 255;
const PRICE_MAX = 99_999_999.99; // Decimal(10, 2) w backendzie

/** Liczba wpisana przez użytkownika (przecinek albo kropka). `null` dla pustego, `NaN` dla błędnego. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return Number.NaN;
  return Number(t);
}

/** Cena: nieujemna, najwyżej 2 miejsca po przecinku. */
export function parsePrice(text: string): { value: number | null; error: string | null } {
  const t = text.trim().replace(',', '.');
  if (!t) return { value: null, error: null };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { value: null, error: 'Podaj cenę w złotych, np. 25 albo 12,50.' };
  const value = Number(t);
  if (value > PRICE_MAX) return { value: null, error: 'Cena jest za wysoka.' };
  return { value, error: null };
}

/** Współrzędne: obie albo żadna; zaokrąglone do 6 miejsc (Decimal(9, 6) w backendzie). */
export function parseLocation(
  latText: string,
  lngText: string,
): { latitude: number | null; longitude: number | null; errors: ListingFormErrors } {
  const errors: ListingFormErrors = {};
  const lat = parseDecimal(latText);
  const lng = parseDecimal(lngText);
  if (lat !== null && (Number.isNaN(lat) || lat < -90 || lat > 90)) errors.latitude = 'Szerokość od -90 do 90.';
  if (lng !== null && (Number.isNaN(lng) || lng < -180 || lng > 180)) errors.longitude = 'Długość od -180 do 180.';
  if (lat === null && lng !== null && !errors.longitude) errors.latitude = 'Podaj obie współrzędne albo żadną.';
  if (lng === null && lat !== null && !errors.latitude) errors.longitude = 'Podaj obie współrzędne albo żadną.';
  if (Object.keys(errors).length || lat === null || lng === null) {
    return { latitude: null, longitude: null, errors };
  }
  const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
  return { latitude: round6(lat), longitude: round6(lng), errors };
}

/** Walidacja i ciało POST/PATCH. Cena tylko dla „sprzedam” (inne typy wysyłają `null`). */
export function buildListingPayload(
  form: ListingForm,
): { payload: ListingPayload; errors: null } | { payload: null; errors: ListingFormErrors } {
  const errors: ListingFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = 'Podaj tytuł.';
  else if (title.length > TITLE_MAX) errors.title = `Tytuł może mieć najwyżej ${TITLE_MAX} znaków.`;

  let price: number | null = null;
  if (form.type === 'sell') {
    const parsed = parsePrice(form.price);
    if (parsed.error) errors.price = parsed.error;
    price = parsed.value;
  }

  const location = parseLocation(form.latitude, form.longitude);
  Object.assign(errors, location.errors);

  if (Object.keys(errors).length) return { payload: null, errors };
  const description = form.description.trim();
  return {
    payload: {
      type: form.type,
      title,
      description: description || null,
      component_id: form.item?.kind === 'component' ? form.item.id : null,
      device_id: form.item?.kind === 'device' ? form.item.id : null,
      price,
      latitude: location.latitude,
      longitude: location.longitude,
    },
    errors: null,
  };
}

/** Pole liczbowe z wartości z API (`450` → `"450"`, `12.5` → `"12,5"`). */
export function numberToField(value: number | null | undefined): string {
  return value == null ? '' : String(value).replace('.', ',');
}

/** Usterki przekazane w parametrze trasy (`faults`): jedna na linię. */
export function parseFaultsParam(value: string | string[] | undefined): string[] {
  const text = Array.isArray(value) ? value.join('\n') : (value ?? '');
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Pierwsza wartość parametru trasy. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Dodatni identyfikator z parametru trasy albo `null`. */
export function idParam(value: string | string[] | undefined): number | null {
  const text = firstParam(value);
  if (!text || !/^\d+$/.test(text)) return null;
  const id = Number(text);
  return id >= 1 ? id : null;
}

// ---------- Sprzedaż / oddanie ----------

/** Lista kandydatów na kupującego: bez siebie, z filtrem po nicku, rozmówcy z czatu na początku. */
export function buyerCandidates(
  usernames: readonly string[],
  query: string,
  self: string | null,
  preferred: readonly string[] = [],
): string[] {
  const q = query.trim().toLocaleLowerCase('pl');
  const unique = [...new Set([...preferred, ...usernames])];
  return unique.filter((name) => name !== self && (!q || name.toLocaleLowerCase('pl').includes(q)));
}

/** Ciało POST `/listings/{id}/sold`: cena wymagana dla sell, 0 dla give. */
export function buildSoldPayload(
  type: ListingType,
  priceText: string,
  buyer: string | null,
): { payload: { buyer_username: string; sold_price: number }; error: null } | { payload: null; error: string } {
  if (type !== 'sell' && type !== 'give') {
    return { payload: null, error: 'Tylko ogłoszenia „sprzedam” i „oddam” można tak oznaczyć.' };
  }
  let soldPrice = 0;
  if (type === 'sell') {
    const parsed = parsePrice(priceText);
    if (parsed.error) return { payload: null, error: parsed.error };
    if (parsed.value === null) return { payload: null, error: 'Podaj cenę sprzedaży.' };
    soldPrice = parsed.value;
  }
  if (!buyer) {
    return { payload: null, error: type === 'give' ? 'Wybierz osobę, która odebrała.' : 'Wybierz kupującego.' };
  }
  return { payload: { buyer_username: buyer, sold_price: soldPrice }, error: null };
}

/** `2026-12-02T20:03:49` → `2.12.2026` (bez strefy czasowej, jak zwraca backend). */
export function formatDate(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return '';
  return `${Number(match[3])}.${match[2]}.${match[1]}`;
}

export type DuckValuationItem = { name: string; price: string };
export type DuckValuation = { items: DuckValuationItem[]; summary: string | null };

const VALUATION_HEADER = /^\s*Automatyczna wycena AI Kaczki\.?\s*$/im;
const VALUATION_START = /Wykryte komponenty:/i;
const VALUATION_END = /spakowanych do worka\.?/i;

/**
 * Wycena z opisu ogłoszenia z worka: tekst od „Wykryte komponenty:” do „spakowanych do worka.”.
 * Zwraca listę „nazwa (~cena)”, zdanie podsumowania i opis bez tego fragmentu (i bez nagłówka
 * „Automatyczna wycena AI Kaczki.”, który jest teraz napisem na przycisku). Brak fragmentu = `valuation: null`.
 */
export function splitDuckValuation(description: string | null | undefined): {
  valuation: DuckValuation | null;
  rest: string;
} {
  const text = description ?? '';
  const start = VALUATION_START.exec(text);
  const end = start ? VALUATION_END.exec(text.slice(start.index)) : null;
  if (!start || !end) return { valuation: null, rest: text };

  const stop = start.index + end.index + end[0].length;
  const block = text.slice(start.index + start[0].length, stop);
  const items: DuckValuationItem[] = [];
  const itemPattern = /([^,(\n]+?)\s*\(([^)]*)\)/g;
  let lastEnd = 0;
  for (let match = itemPattern.exec(block); match; match = itemPattern.exec(block)) {
    items.push({ name: match[1].replace(/^[\s.:]+/, '').trim(), price: match[2].trim() });
    lastEnd = match.index + match[0].length;
  }
  const summary = block.slice(lastEnd).replace(/^[\s.,]+/, '').trim() || null;
  const rest = (text.slice(0, start.index) + text.slice(stop)).replace(VALUATION_HEADER, '').trim();
  return { valuation: { items, summary }, rest };
}

/** Suma szacowanych cen komponentów z wyceny AI Kaczki w opisie albo `null`. */
export function duckValuationEstimate(description: string | null | undefined): number | null {
  const { valuation } = splitDuckValuation(description);
  if (!valuation || valuation.items.length === 0) return null;
  let total = 0;
  let count = 0;
  for (const item of valuation.items) {
    const match = /(\d+(?:[.,]\d+)?)/.exec(item.price);
    if (!match) continue;
    const value = Number(match[1].replace(',', '.'));
    if (Number.isFinite(value)) {
      total += value;
      count += 1;
    }
  }
  return count > 0 ? Math.round(total * 100) / 100 : null;
}
