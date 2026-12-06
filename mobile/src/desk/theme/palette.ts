/**
 * Paleta widoku na PC (gui/palette.css): osiem kolorów, z których liczone są wszystkie inne
 * (przezroczystości). Gotowe zestawy: Nostromo (domyślny) i Halloween Glow; każdy kolor można
 * nadpisać w Ustawieniach > Paleta.
 */

export const PALETTE_SLOTS = ['bg', 'panel', 'deep', 'primary', 'text', 'good', 'alert', 'info'] as const;
export type PaletteSlot = (typeof PALETTE_SLOTS)[number];
export type PaletteColors = Record<PaletteSlot, string>;

export const SLOT_LABELS: Record<PaletteSlot, string> = {
  bg: 'Tło',
  panel: 'Karty',
  deep: 'Linie',
  primary: 'Akcje',
  text: 'Tekst',
  good: 'Mam',
  alert: 'Braki',
  info: 'Treść',
};

type Preset = {
  label: string;
  colors: PaletteColors;
  /** Kolory typów ogłoszeń i zabarwienie mapy, gdy nie wynikają wprost z miejsc. */
  seek?: string;
  seekInk?: string;
  mapTint?: string;
};

export const PRESETS = {
  nostromo: {
    label: 'Nostromo',
    colors: {
      bg: '#13151C',
      panel: '#20232E',
      deep: '#292D3B',
      primary: '#FF963F',
      text: '#E2D2B9',
      good: '#9DC875',
      alert: '#F18373',
      info: '#4B8AAA',
    },
  },
  halloween: {
    label: 'Halloween Glow',
    colors: {
      bg: '#0A0A0A',
      panel: '#0A0A0A',
      deep: '#3D1A3D',
      primary: '#FF6700',
      text: '#FFB627',
      good: '#FFB627',
      alert: '#9B1D20',
      info: '#FFB627',
    },
    seek: '#3D1A3D',
    seekInk: '#FFB627',
    mapTint: '#FFB627',
  },
} satisfies Record<string, Preset>;

export type PresetId = keyof typeof PRESETS;
export const DEFAULT_PRESET: PresetId = 'nostromo';

export function isPresetId(value: unknown): value is PresetId {
  return typeof value === 'string' && value in PRESETS;
}

export type DeskPaletteSetting = { preset: PresetId; custom: Partial<PaletteColors> };
export const DEFAULT_DESK_PALETTE: DeskPaletteSetting = { preset: DEFAULT_PRESET, custom: {} };

const HEX = /^#[0-9a-f]{6}$/i;
export function isHex(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

/** Odczyt odporny na stare lub uszkodzone dane. */
export function parseDeskPalette(value: unknown): DeskPaletteSetting {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_DESK_PALETTE, custom: {} };
  const v = value as Record<string, unknown>;
  const custom: Partial<PaletteColors> = {};
  if (typeof v.custom === 'object' && v.custom !== null) {
    for (const slot of PALETTE_SLOTS) {
      const c = (v.custom as Record<string, unknown>)[slot];
      if (isHex(c)) custom[slot] = c.toUpperCase();
    }
  }
  return { preset: isPresetId(v.preset) ? v.preset : DEFAULT_PRESET, custom };
}

/** `#RRGGBB` z przezroczystością jako `rgba(...)`. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export type DeskColors = {
  palette: PaletteColors;
  bg: string;
  panel: string;
  panel2: string;
  line: string;
  line2: string;
  text: string;
  muted: string;
  dim: string;
  accent: string;
  accentSoft: string;
  accentLine: string;
  content: string;
  contentSoft: string;
  contentLine: string;
  good: string;
  goodSoft: string;
  alert: string;
  alertSoft: string;
  alertLine: string;
  types: { sell: string; give: string; seek: string; trade: string };
  seekInk: string;
  mapTint: string;
};

/** Wszystkie kolory interfejsu z ośmiu miejsc palety. */
export function deskColors(setting: DeskPaletteSetting): DeskColors {
  const preset: Preset = PRESETS[setting.preset];
  const p: PaletteColors = { ...preset.colors, ...setting.custom };
  return {
    palette: p,
    bg: p.bg,
    panel: p.panel,
    panel2: p.deep,
    line: p.deep,
    line2: alpha(p.text, 0.22),
    text: p.text,
    muted: alpha(p.text, 0.62),
    dim: alpha(p.text, 0.42),
    accent: p.primary,
    accentSoft: alpha(p.primary, 0.14),
    accentLine: alpha(p.primary, 0.55),
    content: p.info,
    contentSoft: alpha(p.info, 0.16),
    contentLine: alpha(p.info, 0.5),
    good: p.good,
    goodSoft: alpha(p.good, 0.12),
    alert: p.alert,
    alertSoft: alpha(p.alert, 0.08),
    alertLine: alpha(p.alert, 0.55),
    types: { sell: p.primary, give: p.good, seek: preset.seek ?? p.info, trade: p.alert },
    seekInk: preset.seekInk ?? p.bg,
    mapTint: preset.mapTint ?? p.info,
  };
}
