/**
 * Wycena pozycji katalogu: obsługuje aktywne typy ogłoszeń (`sell`, `give`, `seek`, `trade`),
 * realną medianę (`price_stats` / aktywne `sell`), flagę `hasFreeListing` oraz deterministyczną
 * wycenę szacunkową na podstawie kategorii i identyfikatora pozycji.
 */
import { LISTING_TYPE_LABELS, formatPrice } from './logic';

export type CatalogPriceKind = 'real' | 'offer' | 'estimated';

export type CatalogPriceDisplay = {
  kind: CatalogPriceKind;
  amount: number;
  label: string;
  translatable: boolean;
  offerType?: 'give' | 'seek' | 'trade';
};

type Range = readonly [number, number];

const COMPONENT_PASSIVE: ReadonlySet<string> = new Set([
  'rezystor',
  'kondensator',
  'cewka',
  'dławik',
  'złącze',
  'przełącznik',
  'bezpiecznik',
  'dioda',
  'led',
  'kwarc',
]);

const COMPONENT_SEMIS: ReadonlySet<string> = new Set([
  'tranzystor',
  'tyrystor',
  'triak',
  'czujnik',
  'optoelektronika',
  'stabilizator',
  'regulator',
  'interfejs',
  'wzmacniacz operacyjny',
]);

const COMPONENT_LOGIC: ReadonlySet<string> = new Set([
  'mikrokontroler',
  'procesor',
  'pamięć',
  'układ scalony',
  'logika',
  'fpga',
  'moduł radiowy',
  'rf',
  'antena',
  'komunikacja',
  'przetwornik',
  'oscylator',
  'moduł',
  'wyświetlacz',
  'sterownik',
]);

const COMPONENT_POWER: ReadonlySet<string> = new Set([
  'silnik',
  'wentylator',
  'zasilanie',
  'przetwornica',
  'transformator',
  'przekaźnik',
  'akumulator',
  'ogniwo',
  'audio',
  'wzmacniacz',
  'głośnik',
]);

const DEVICE_SMALL: ReadonlySet<string> = new Set([
  'mysz',
  'klawiatura',
  'trackball',
  'zasilacz',
  'lutownica',
  'kontroler do gier',
  'słuchawki',
  'pilot',
  'ładowarka',
]);

const DEVICE_MID: ReadonlySet<string> = new Set([
  'radio',
  'głośnik',
  'odtwarzacz',
  'mikser',
  'router',
  'switch',
  'modem',
  'access point',
  'drukarka',
  'skaner',
  'kamera',
  'aparat',
  'multimetr',
  'stacja lutownicza',
  'płytka rozwojowa',
  'komputer jednopłytkowy',
  'czytnik e-book',
  'smartwatch',
  'zasilacz laboratoryjny',
]);

const DEVICE_HIGH: ReadonlySet<string> = new Set([
  'laptop',
  'komputer',
  'serwer',
  'tablet',
  'monitor',
  'telefon',
  'konsola',
  'telewizor',
  'oscyloskop',
  'wzmacniacz',
  'wzmacniacz słuchawkowy',
  'syntezator',
  'efekt gitarowy',
]);

function categoryRange(type: 'component' | 'device', category?: string | null): Range {
  const key = category?.trim().toLocaleLowerCase('pl') ?? '';
  if (type === 'component') {
    if (COMPONENT_PASSIVE.has(key)) return [2, 15];
    if (COMPONENT_SEMIS.has(key)) return [4, 28];
    if (COMPONENT_LOGIC.has(key)) return [12, 65];
    if (COMPONENT_POWER.has(key)) return [15, 85];
    return [8, 45];
  }
  if (DEVICE_SMALL.has(key)) return [25, 95];
  if (DEVICE_MID.has(key)) return [70, 280];
  if (DEVICE_HIGH.has(key)) return [180, 650];
  return [55, 220];
}

function stableHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministyczna szacunkowa cena w PLN dla pozycji katalogu bez realnych wycen. */
export function estimateCatalogPrice(
  type: 'component' | 'device',
  id: number,
  category?: string | null,
  name?: string | null,
): number {
  const [min, max] = categoryRange(type, category);
  const hash = stableHash(`${type}:${id}:${name ?? ''}`);
  const ratio = (hash % 10000) / 9999;
  return Math.round(min + ratio * (max - min));
}

export function resolveCatalogPrice(input: {
  type: 'component' | 'device';
  id: number;
  category?: string | null;
  name?: string | null;
  medianPrice?: number | string | null;
  hasFreeListing?: boolean;
  activeListingType?: 'sell' | 'give' | 'seek' | 'trade' | null;
}): CatalogPriceDisplay {
  const raw = input.medianPrice;
  const parsed = raw === null || raw === undefined || raw === '' ? Number.NaN : Number(raw);
  const realAmount = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const fallbackAmount = realAmount ?? estimateCatalogPrice(input.type, input.id, input.category, input.name);

  if (input.activeListingType === 'sell') {
    return realAmount != null
      ? { kind: 'real', amount: realAmount, label: formatPrice(realAmount), translatable: false }
      : { kind: 'estimated', amount: fallbackAmount, label: `~${formatPrice(fallbackAmount)}`, translatable: false };
  }

  if (
    input.activeListingType === 'give' ||
    input.activeListingType === 'seek' ||
    input.activeListingType === 'trade'
  ) {
    return {
      kind: 'offer',
      offerType: input.activeListingType,
      amount: fallbackAmount,
      label: LISTING_TYPE_LABELS[input.activeListingType],
      translatable: true,
    };
  }

  if (realAmount != null) {
    return { kind: 'real', amount: realAmount, label: formatPrice(realAmount), translatable: false };
  }

  if (input.hasFreeListing) {
    return { kind: 'offer', offerType: 'give', amount: fallbackAmount, label: 'Oddam', translatable: true };
  }

  return { kind: 'estimated', amount: fallbackAmount, label: `~${formatPrice(fallbackAmount)}`, translatable: false };
}
