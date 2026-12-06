/**
 * Palety kolorów z projektu (docs/mobile/projekt/projekt_canva.html, CSS `:root` i `.theme-*`).
 * Ekran Ustawień pokazuje je w tej kolejności, z próbkami `swatches`.
 */

export const THEME_IDS = ['dark', 'phosphor', 'mocha', 'macchiato', 'frappe', 'latte'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type ThemeColors = {
  bg: string;
  panel: string;
  panel2: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  green: string;
  red: string;
  /**
   * Czwarty kolor palety (czat, AI, „szukam”): niebieski w Nostromo i Phosphor,
   * fiolet w Catppuccin, gdzie akcent jest już niebieski.
   */
  info: string;
  /** Tło dolnej nawigacji i obramowanie między przyciskami. */
  bottomBar: string;
  bottomDivider: string;
  /** Tło aktywnej zakładki, mojego dymka w czacie i kafelka kaczki. */
  highlight: string;
  /** Tło pól tekstowych i wyszukiwarki. */
  inputBg: string;
  placeholder: string;
  /** Tekst na przycisku w kolorze akcentu. */
  onAccent: string;
  /** Tło komunikatu (toast). */
  toastBg: string;
  /** Gradient kafelka kaczki (od, do). */
  duckTile: [string, string];
};

export type Theme = {
  id: ThemeId;
  name: string;
  isLight: boolean;
  swatches: string[];
  colors: ThemeColors;
};

type Base = Pick<ThemeColors, 'bg' | 'panel' | 'panel2' | 'line' | 'text' | 'muted' | 'accent' | 'green' | 'red' | 'info'>;

/** Palety inne niż domyślna: w CSS mają wspólne reguły `body[class*="theme-"]`. */
function derived(base: Base): ThemeColors {
  return {
    ...base,
    bottomBar: base.panel2,
    bottomDivider: base.line,
    highlight: base.panel2,
    inputBg: base.panel,
    placeholder: base.muted,
    onAccent: base.bg,
    toastBg: base.panel2,
    duckTile: [base.panel2, base.panel2],
  };
}

export const THEMES: Record<ThemeId, Theme> = {
  dark: {
    id: 'dark',
    name: 'Nostromo',
    isLight: false,
    swatches: ['#13151c', '#20232e', '#292d3b', '#ff963f', '#e2d2b9', '#9dc875', '#f18373', '#4b8aaa'],
    colors: {
      bg: '#13151c',
      panel: '#20232e',
      panel2: '#292d3b',
      line: '#554b4b',
      text: '#e2d2b9',
      muted: '#c2b6a5',
      accent: '#ff963f',
      green: '#9dc875',
      red: '#f18373',
      info: '#4b8aaa',
      bottomBar: '#25232a',
      bottomDivider: '#393840',
      highlight: '#332b2a',
      inputBg: '#11141b',
      placeholder: '#aaa093',
      onAccent: '#16171d',
      toastBg: '#303629',
      duckTile: ['#403227', '#25232a'],
    },
  },
  phosphor: {
    id: 'phosphor',
    name: 'Phosphor CRT',
    isLight: false,
    swatches: ['#08110e', '#10251a', '#173b29', '#477b5f', '#7fffc1', '#86ffad', '#ff8378', '#48baff'],
    colors: derived({
      bg: '#08110e',
      panel: '#10251a',
      panel2: '#173b29',
      line: '#477b5f',
      text: '#c9ffe3',
      muted: '#9bd5b4',
      accent: '#7fffc1',
      green: '#86ffad',
      red: '#ff8378',
      info: '#48baff',
    }),
  },
  mocha: {
    id: 'mocha',
    name: 'Catppuccin Mocha',
    isLight: false,
    swatches: ['#1e1e2e', '#313244', '#45475a', '#6c7086', '#cdd6f4', '#89b4fa', '#a6e3a1', '#f38ba8'],
    colors: derived({
      bg: '#1e1e2e',
      panel: '#313244',
      panel2: '#45475a',
      line: '#6c7086',
      text: '#cdd6f4',
      muted: '#bac2de',
      accent: '#89b4fa',
      green: '#a6e3a1',
      red: '#f38ba8',
      info: '#cba6f7',
    }),
  },
  macchiato: {
    id: 'macchiato',
    name: 'Catppuccin Macchiato',
    isLight: false,
    swatches: ['#24273a', '#363a4f', '#494d64', '#6e738d', '#cad3f5', '#8aadf4', '#a6da95', '#ed8796'],
    colors: derived({
      bg: '#24273a',
      panel: '#363a4f',
      panel2: '#494d64',
      line: '#6e738d',
      text: '#cad3f5',
      muted: '#b8c0e0',
      accent: '#8aadf4',
      green: '#a6da95',
      red: '#ed8796',
      info: '#c6a0f6',
    }),
  },
  frappe: {
    id: 'frappe',
    name: 'Catppuccin Frappé',
    isLight: false,
    swatches: ['#303446', '#414559', '#51576d', '#737994', '#c6d0f5', '#8caaee', '#a6d189', '#e78284'],
    colors: derived({
      bg: '#303446',
      panel: '#414559',
      panel2: '#51576d',
      line: '#737994',
      text: '#c6d0f5',
      muted: '#b5bfe2',
      accent: '#8caaee',
      green: '#a6d189',
      red: '#e78284',
      info: '#ca9ee6',
    }),
  },
  latte: {
    id: 'latte',
    name: 'Catppuccin Latte',
    isLight: true,
    swatches: ['#eff1f5', '#dce0e8', '#bcc0cc', '#8c8fa1', '#4c4f69', '#0045c5', '#40a02b', '#d20f39'],
    colors: derived({
      bg: '#eff1f5',
      panel: '#ffffff',
      panel2: '#dce0e8',
      line: '#8c8fa1',
      text: '#282b3c',
      muted: '#4c5068',
      accent: '#0045c5',
      green: '#286b29',
      red: '#a42539',
      info: '#8839ef',
    }),
  },
};

export const DEFAULT_THEME: ThemeId = 'dark';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}
