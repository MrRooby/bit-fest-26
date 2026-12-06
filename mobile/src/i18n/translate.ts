/**
 * Tłumaczenie tekstów interfejsu. Źródłem jest tekst polski; dla ślōnskiego i angielskiego
 * podmieniamy frazy ze słowników `SZL_WORDS` i `EN_WORDS` (jak `szlText` w projekcie), ale:
 * - w jednym przebiegu (przetłumaczony fragment nie jest tłumaczony drugi raz),
 * - tylko całe słowa (np. „Cena” nie zmienia „Cenach”),
 * - dłuższe frazy mają pierwszeństwo przed krótszymi.
 */
import { EN_WORDS } from './en';
import { SZL_WORDS } from './szl';

export const LANGUAGES = ['pl', 'szl', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<Language, string> = {
  pl: 'Polski',
  szl: 'Ślōnski',
  en: 'English',
};

export const DEFAULT_LANGUAGE: Language = 'pl';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

type Entry = { source: string; lower: string; translated: string };

function lower(text: string): string {
  return text.toLocaleLowerCase('pl');
}

/** Litera w dowolnym alfabecie (ma różne wielkie i małe formy) albo cyfra. */
function isWordChar(char: string | undefined): boolean {
  if (!char) return false;
  return char.toLowerCase() !== char.toUpperCase() || (char >= '0' && char <= '9');
}

function isUpper(char: string): boolean {
  return char !== char.toLocaleLowerCase('pl') && char === char.toLocaleUpperCase('pl');
}

function isLower(char: string): boolean {
  return char !== char.toLocaleUpperCase('pl') && char === char.toLocaleLowerCase('pl');
}

/**
 * Wielkość liter jak w tekście źródłowym: CAŁE WIELKIE, a dla pierwszej litery
 * „Słowo” → „Słowo” i „słowo” → „słowo”, nawet gdy wpis w słowniku ma inną wielkość.
 */
function matchCase(source: string, entry: Entry): string {
  const translated = entry.translated;
  const hasLetters = source.toLowerCase() !== source.toUpperCase();
  if (hasLetters && source.length > 1 && source === source.toUpperCase()) return translated.toUpperCase();
  const first = translated.charAt(0);
  if (isUpper(source.charAt(0)) && isLower(first)) return first.toLocaleUpperCase('pl') + translated.slice(1);
  if (isLower(source.charAt(0)) && isUpper(entry.source.charAt(0)) && isUpper(first)) {
    return first.toLocaleLowerCase('pl') + translated.slice(1);
  }
  return translated;
}

const DICTS: Record<Exclude<Language, 'pl'>, Record<string, string>> = {
  szl: SZL_WORDS,
  en: EN_WORDS,
};

const cachedEntries = new Map<Exclude<Language, 'pl'>, Entry[]>();

function entriesFor(language: Exclude<Language, 'pl'>): Entry[] {
  let list = cachedEntries.get(language);
  if (!list) {
    list = Object.entries(DICTS[language])
      .map(([source, translated]) => ({ source, lower: lower(source), translated }))
      .sort((a, b) => b.lower.length - a.lower.length);
    cachedEntries.set(language, list);
  }
  return list;
}

export function translate(text: string, language: Language): string {
  if (language === 'pl' || !text) return text;
  const list = entriesFor(language);
  const lowered = lower(text);
  // Zamiana na małe litery w języku polskim nie zmienia długości tekstu,
  // więc pozycje w `lowered` i `text` się pokrywają.
  if (lowered.length !== text.length) return text;

  let out = '';
  let i = 0;
  while (i < text.length) {
    let matched: Entry | null = null;
    if (!isWordChar(text[i - 1])) {
      for (const entry of list) {
        if (matched && entry.lower.length < matched.lower.length) break;
        const end = i + entry.lower.length;
        if (lowered.startsWith(entry.lower, i) && !isWordChar(text[end])) {
          if (!matched) matched = entry;
          if (text.startsWith(entry.source, i)) {
            matched = entry;
            break;
          }
        }
      }
    }
    if (matched) {
      out += matchCase(text.slice(i, i + matched.lower.length), matched);
      i += matched.lower.length;
    } else {
      out += text[i];
      i += 1;
    }
  }
  return out;
}
