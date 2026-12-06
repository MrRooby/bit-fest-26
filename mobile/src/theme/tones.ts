/**
 * Kolory „tonów” z palety: akcent, zielony, czerwony, czwarty kolor (`info`) i kolor tekstu.
 * Dzięki nim typy ogłoszeń, zakładki, nagłówki i przyciski używają całej palety, a nie tylko akcentu.
 */
import type { ThemeColors } from './themes';

export type Tone = 'accent' | 'green' | 'red' | 'info' | 'text';

export function toneColor(colors: ThemeColors, tone: Tone): string {
  return colors[tone];
}

/** Kolejność tonów nagłówków sekcji (bez zielonego, żeby go nie było za dużo). */
const HEADING_TONES: readonly Tone[] = ['accent', 'info', 'red'];

/** Stały ton nagłówka sekcji wyliczony z jego tekstu (ten sam nagłówek ma zawsze ten sam kolor). */
export function headingTone(text: string): Tone {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return HEADING_TONES[hash % HEADING_TONES.length];
}

/**
 * Ton przycisku po jego (polskiej) etykiecie: usuwanie czerwone, rozmowa i AI w czwartym kolorze,
 * reszta (także dodawanie i zapis) w akcencie.
 */
export function buttonTone(label: string): Tone {
  const text = label.trim();
  if (/^(Usuń|Tak, usuń|Wyczyść|Wyloguj)/i.test(text)) return 'red';
  if (/(Napisz|Zapytaj|Kaczk|AI\b|Wiadomości|Czat|Rozmow|Wyślij)/i.test(text)) return 'info';
  return 'accent';
}
