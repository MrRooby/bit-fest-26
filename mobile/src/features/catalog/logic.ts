/**
 * Czyste funkcje katalogu: stronicowanie, teksty liczników, ceny, walidacja formularzy
 * zgodna ze schematami backendu i różnice list przy zapisie urządzenia.
 * Bez importów React Native, żeby dało się je testować w Jest.
 */
import type { Page } from '@/api/types';
import type { TrustRank } from '@/ui/trust';

import type {
  CategoryGroup,
  ComponentInput,
  DeviceInput,
  DocLink,
  ListingType,
  RequiredComponentInput,
} from './types';

/** Rozmiar strony list katalogu. */
export const PAGE_SIZE = 20;

/** Offset następnej strony albo `undefined`, gdy wczytano wszystko. */
export function nextOffset(page: Pick<Page<unknown>, 'items' | 'offset' | 'total'>): number | undefined {
  const next = page.offset + page.items.length;
  return page.items.length > 0 && next < page.total ? next : undefined;
}

/** Odmiana polska: 1 wynik, 2 wyniki, 5 wyników, 22 wyniki, 12 wyników. */
export function pluralPl(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return one;
  const last = n % 10;
  const lastTwo = n % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

export function resultsLabel(count: number): string {
  return `${count} ${pluralPl(count, 'wynik', 'wyniki', 'wyników')}`;
}

export function componentsCountLabel(count: number): string {
  return `${count} ${pluralPl(count, 'komponent', 'komponenty', 'komponentów')}`;
}

/** Cena w złotych: `12.5` → `12,50 zł`; brak → `—`. */
export function formatPrice(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  const fixed = n.toFixed(2).replace('.', ',');
  return `${fixed.endsWith(',00') ? fixed.slice(0, -3) : fixed} zł`;
}

export function deviceTitle(device: { manufacturer: string; model: string }): string {
  return `${device.manufacturer} ${device.model}`.trim();
}

/** Linki dokumentacji: najpierw producent, AllDatasheet jako zapas. */
export function sortDocs(docs: readonly DocLink[]): DocLink[] {
  const rank = (d: DocLink) => (d.source === 'manufacturer' ? 0 : 1);
  return [...docs].sort((a, b) => rank(a) - rank(b));
}

/** Podpis zdjęcia (atrybucja). `null`, gdy nie ma kogo podpisać (np. zdjęcia systemowe). */
export function imageCredit(image: {
  author: string | null;
  license: string | null;
  uploaded_by?: string | null;
}): { author: string | null; license: string | null } | null {
  const uploader = image.uploaded_by && image.uploaded_by !== 'system' ? image.uploaded_by : null;
  const author = image.author?.trim() || uploader;
  const license = image.license?.trim() || null;
  if (!author && !license) return null;
  return { author: author ?? null, license };
}

/** Kategorie bez pustych i powtórzeń, alfabetycznie po polsku. */
export function uniqueCategories(items: readonly { category: string | null }[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const c = item.category?.trim();
    if (c) set.add(c);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'pl'));
}

export const OTHER_CATEGORY_GROUP = 'Inne';

export const DEVICE_CATEGORY_GROUPS: readonly { name: string; categories: readonly string[] }[] = [
  {
    name: 'Komputery i peryferia',
    categories: ['laptop', 'komputer jednopłytkowy', 'klawiatura', 'trackball', 'komputer', 'monitor', 'drukarka', 'skaner', 'mysz', 'serwer'],
  },
  {
    name: 'Audio i muzyka',
    categories: ['wzmacniacz', 'wzmacniacz słuchawkowy', 'słuchawki', 'syntezator', 'efekt gitarowy', 'głośnik', 'odtwarzacz', 'radio', 'mikser'],
  },
  {
    name: 'Mobilne i sieciowe',
    categories: ['telefon', 'smartwatch', 'czytnik e-book', 'router', 'tablet', 'switch', 'modem', 'access point'],
  },
  {
    name: 'Warsztat i elektronika',
    categories: ['lutownica', 'płytka rozwojowa', 'zasilacz', 'zasilacz laboratoryjny', 'multimetr', 'oscyloskop', 'stacja lutownicza'],
  },
  {
    name: 'Rozrywka i RTV',
    categories: ['konsola', 'kontroler do gier', 'telewizor', 'kamera', 'aparat'],
  },
];

export const COMPONENT_CATEGORY_GROUPS: readonly { name: string; categories: readonly string[] }[] = [
  {
    name: 'Układy cyfrowe i logika',
    categories: ['mikrokontroler', 'procesor', 'pamięć', 'układ scalony', 'logika', 'fpga'],
  },
  {
    name: 'Półprzewodniki dyskretne',
    categories: ['tranzystor', 'dioda', 'tyrystor', 'triak', 'optoelektronika', 'led'],
  },
  {
    name: 'Zasilanie i moc',
    categories: ['zasilanie', 'stabilizator', 'przetwornica', 'regulator', 'bezpiecznik', 'akumulator', 'ogniwo'],
  },
  {
    name: 'Czujniki i komunikacja',
    categories: ['czujnik', 'interfejs', 'moduł radiowy', 'komunikacja', 'rf', 'antena'],
  },
  {
    name: 'Audio i analog',
    categories: ['audio', 'wzmacniacz', 'wzmacniacz operacyjny', 'przetwornik'],
  },
  {
    name: 'Elementy pasywne i elektromechanika',
    categories: ['rezystor', 'kondensator', 'cewka', 'dławik', 'transformator', 'przekaźnik', 'złącze', 'przełącznik', 'kwarc', 'oscylator', 'silnik', 'wentylator'],
  },
];

function buildGroupLookup(defs: readonly { name: string; categories: readonly string[] }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const group of defs) {
    for (const cat of group.categories) map.set(cat.toLocaleLowerCase('pl'), group.name);
  }
  return map;
}

const DEVICE_GROUP_MAP = buildGroupLookup(DEVICE_CATEGORY_GROUPS);
const COMPONENT_GROUP_MAP = buildGroupLookup(COMPONENT_CATEGORY_GROUPS);

/** Grupa ogólna dla surowej kategorii (case-insensitive) z fallbackiem `'Inne'`. */
export function groupForCategory(kind: 'device' | 'component', category: string | null | undefined): string {
  const clean = category?.trim().toLocaleLowerCase('pl');
  if (!clean) return OTHER_CATEGORY_GROUP;
  const map = kind === 'device' ? DEVICE_GROUP_MAP : COMPONENT_GROUP_MAP;
  return map.get(clean) ?? OTHER_CATEGORY_GROUP;
}

/** Buduje drzewo niepustych grup w stałej kolejności z listy surowych kategorii. */
export function buildCategoryTree(
  kind: 'device' | 'component',
  rawCategories: readonly (string | null | undefined)[],
): CategoryGroup[] {
  const defs = kind === 'device' ? DEVICE_CATEGORY_GROUPS : COMPONENT_CATEGORY_GROUPS;
  const buckets = new Map<string, string[]>();
  for (const def of defs) buckets.set(def.name, []);
  buckets.set(OTHER_GROUP_NAME, []);

  const seen = new Set<string>();
  for (const raw of rawCategories) {
    const val = raw?.trim();
    if (!val) continue;
    const key = val.toLocaleLowerCase('pl');
    if (seen.has(key)) continue;
    seen.add(key);
    const grp = groupForCategory(kind, val);
    buckets.get(grp)!.push(val);
  }

  const order = [...defs.map((d) => d.name), OTHER_GROUP_NAME];
  const result: CategoryGroup[] = [];
  for (const name of order) {
    const cats = buckets.get(name)!;
    if (cats.length > 0) {
      cats.sort((a, b) => a.localeCompare(b, 'pl'));
      result.push({ name, categories: cats });
    }
  }
  return result;
}

const OTHER_GROUP_NAME = OTHER_CATEGORY_GROUP;

/** Łączy drzewa kategorii (np. dla filtra „Wszystko” w zapasie). */
export function mergeCategoryTrees(a: readonly CategoryGroup[], b: readonly CategoryGroup[]): CategoryGroup[] {
  const merged = new Map<string, string[]>();
  const addGroup = (g: CategoryGroup) => {
    const existing = merged.get(g.name) ?? [];
    const seen = new Set(existing.map((c) => c.toLocaleLowerCase('pl')));
    for (const cat of g.categories) {
      if (!seen.has(cat.toLocaleLowerCase('pl'))) {
        seen.add(cat.toLocaleLowerCase('pl'));
        existing.push(cat);
      }
    }
    merged.set(g.name, existing);
  };
  for (const g of a) if (g.name !== OTHER_CATEGORY_GROUP) addGroup(g);
  for (const g of b) if (g.name !== OTHER_CATEGORY_GROUP) addGroup(g);
  for (const g of a) if (g.name === OTHER_CATEGORY_GROUP) addGroup(g);
  for (const g of b) if (g.name === OTHER_CATEGORY_GROUP) addGroup(g);
  return [...merged.entries()]
    .filter(([, cats]) => cats.length > 0)
    .map(([name, cats]) => ({ name, categories: [...cats].sort((x, y) => x.localeCompare(y, 'pl')) }));
}

/** Czy kategoria elementu pasuje do wybranego filtra grupy/kategorii. */
export function matchesCategoryFilter(
  kind: 'device' | 'component',
  itemCategory: string | null | undefined,
  group: string,
  category: string,
): boolean {
  const cleanCat = itemCategory?.trim() ?? '';
  if (category) return cleanCat.toLocaleLowerCase('pl') === category.trim().toLocaleLowerCase('pl');
  if (group) return groupForCategory(kind, cleanCat) === group;
  return true;
}

export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  give: 'Oddam',
  seek: 'Szukam',
  sell: 'Sprzedam',
  trade: 'Wymienię',
};

/** Minimalna ranga zaufania w filtrze katalogu (`''` = każda). */
export const TRUST_FILTER_OPTIONS: readonly { value: '' | TrustRank; label: string }[] = [
  { value: '', label: 'Każda ranga' },
  { value: 'confirmed', label: 'Potwierdzone' },
  { value: 'trusted', label: 'Zaufane' },
  { value: 'verified', label: 'Zweryfikowane' },
];

// --- walidacja (schematy Pydantic backendu) ---

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const URL_RE = /^https?:\/\/\S+$/;
const EAN_RE = /^\d{13}$/;

function optional(value: string): string | null {
  const v = value.trim();
  return v ? v : null;
}

function checkRequired(value: string, max: number): string | undefined {
  const v = value.trim();
  if (!v) return 'Pole jest wymagane.';
  if (v.length > max) return `Najwyżej ${max} znaków.`;
  return undefined;
}

function checkOptional(value: string, max: number): string | undefined {
  return value.trim().length > max ? `Najwyżej ${max} znaków.` : undefined;
}

function checkUrl(value: string): string | undefined {
  const v = value.trim();
  if (!v) return undefined;
  if (v.length > 2048) return 'Najwyżej 2048 znaków.';
  return URL_RE.test(v) ? undefined : 'Link musi zaczynać się od http:// lub https://.';
}

function clean<K extends string>(errors: Record<K, string | undefined>): FieldErrors<K> {
  const out: FieldErrors<K> = {};
  for (const key of Object.keys(errors) as K[]) {
    if (errors[key]) out[key] = errors[key];
  }
  return out;
}

export function isEan(value: string): boolean {
  return EAN_RE.test(value.trim());
}

export type ComponentForm = Record<keyof ComponentInput, string>;

export const EMPTY_COMPONENT_FORM: ComponentForm = {
  part_number: '',
  name: '',
  manufacturer: '',
  category: '',
  description: '',
  manufacturer_doc_url: '',
  alldatasheet_url: '',
};

export function validateComponent(form: ComponentForm): FieldErrors<keyof ComponentForm> {
  return clean({
    part_number: checkRequired(form.part_number, 100),
    name: checkRequired(form.name, 255),
    manufacturer: checkOptional(form.manufacturer, 255),
    category: checkOptional(form.category, 100),
    description: undefined,
    manufacturer_doc_url: checkUrl(form.manufacturer_doc_url),
    alldatasheet_url: checkUrl(form.alldatasheet_url),
  });
}

export function componentInput(form: ComponentForm): ComponentInput {
  return {
    part_number: form.part_number.trim(),
    name: form.name.trim(),
    manufacturer: optional(form.manufacturer),
    category: optional(form.category),
    description: optional(form.description),
    manufacturer_doc_url: optional(form.manufacturer_doc_url),
    alldatasheet_url: optional(form.alldatasheet_url),
  };
}

export function componentForm(c: Partial<Record<keyof ComponentInput, string | null>>): ComponentForm {
  const out = { ...EMPTY_COMPONENT_FORM };
  for (const key of Object.keys(out) as (keyof ComponentForm)[]) out[key] = c[key] ?? '';
  return out;
}

export type DeviceForm = Record<keyof DeviceInput, string>;

export const EMPTY_DEVICE_FORM: DeviceForm = {
  manufacturer: '',
  model: '',
  category: '',
  description: '',
  manufacturer_doc_url: '',
};

export function validateDevice(form: DeviceForm): FieldErrors<keyof DeviceForm> {
  return clean({
    manufacturer: checkRequired(form.manufacturer, 255),
    model: checkRequired(form.model, 255),
    category: checkOptional(form.category, 100),
    description: undefined,
    manufacturer_doc_url: checkUrl(form.manufacturer_doc_url),
  });
}

export function deviceInput(form: DeviceForm): DeviceInput {
  return {
    manufacturer: form.manufacturer.trim(),
    model: form.model.trim(),
    category: optional(form.category),
    description: optional(form.description),
    manufacturer_doc_url: optional(form.manufacturer_doc_url),
  };
}

export function deviceForm(d: Partial<Record<keyof DeviceInput, string | null>>): DeviceForm {
  const out = { ...EMPTY_DEVICE_FORM };
  for (const key of Object.keys(out) as (keyof DeviceForm)[]) out[key] = d[key] ?? '';
  return out;
}

/** Błąd nowej nazwy handlowej albo `null`. */
export function tradeNameError(value: string, existing: readonly string[]): string | null {
  const v = value.trim();
  if (!v) return 'Wpisz nazwę handlową.';
  if (v.length > 255) return 'Najwyżej 255 znaków.';
  if (existing.some((e) => e.toLocaleLowerCase('pl') === v.toLocaleLowerCase('pl'))) return 'Ta nazwa już jest na liście.';
  return null;
}

/** Błąd nowego kodu EAN albo `null`. */
export function eanError(value: string, existing: readonly string[]): string | null {
  const v = value.trim();
  if (!isEan(v)) return 'Kod EAN ma 13 cyfr.';
  if (existing.includes(v)) return 'Ten kod już jest na liście.';
  return null;
}

export type InstructionForm = { title: string; content: string };

export function validateInstruction(
  form: InstructionForm,
  components: readonly RequiredComponentInput[],
): FieldErrors<'title' | 'content' | 'components'> {
  const ids = components.map((c) => c.component_id);
  return clean({
    title: checkRequired(form.title, 255),
    content: form.content.trim() ? undefined : 'Pole jest wymagane.',
    components: new Set(ids).size !== ids.length ? 'Każdy komponent może wystąpić tylko raz.' : undefined,
  });
}

/** Ilość z pola tekstowego: liczba całkowita >= 1 albo `null`. */
export function parseQuantity(text: string): number | null {
  const v = text.trim();
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= 1_000_000 ? n : null;
}

/** Komponent na liście formularza (urządzenie, instrukcja). */
export type PickedComponent = { component_id: number; part_number: string; name: string; quantity: number };

/** Dodaje komponent albo zwiększa ilość, jeśli już jest na liście. */
export function addPicked(list: readonly PickedComponent[], item: PickedComponent): PickedComponent[] {
  const existing = list.find((c) => c.component_id === item.component_id);
  if (!existing) return [...list, item];
  return list.map((c) => (c.component_id === item.component_id ? { ...c, quantity: c.quantity + item.quantity } : c));
}

// --- różnice przy zapisie urządzenia (osobne endpointy dodawania i usuwania) ---

export function diffStrings(before: readonly string[], after: readonly string[]): { add: string[]; remove: string[] } {
  return {
    add: after.filter((v) => !before.includes(v)),
    remove: before.filter((v) => !after.includes(v)),
  };
}

/**
 * Zmiany zawartości urządzenia. Backend nie ma zmiany ilości, więc nowa ilość to usunięcie i ponowne dodanie.
 */
export function diffComponents(
  before: readonly RequiredComponentInput[],
  after: readonly RequiredComponentInput[],
): { add: RequiredComponentInput[]; remove: number[] } {
  const prev = new Map(before.map((c) => [c.component_id, c.quantity]));
  const next = new Map(after.map((c) => [c.component_id, c.quantity]));
  const remove: number[] = [];
  const add: RequiredComponentInput[] = [];
  for (const [id, qty] of prev) {
    if (!next.has(id) || next.get(id) !== qty) remove.push(id);
  }
  for (const [id, qty] of next) {
    if (prev.get(id) !== qty) add.push({ component_id: id, quantity: qty });
  }
  return { add, remove };
}

/** Parametr trasy (`?id=12`) jako liczba dodatnia albo `null`. */
export function routeId(value: string | string[] | undefined): number | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 ? n : null;
}

/** Ten sam nick, bez rozróżniania wielkości liter. */
export function sameUser(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
