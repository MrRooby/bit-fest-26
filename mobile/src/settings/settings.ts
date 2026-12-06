/**
 * Ustawienia aplikacji trzymane w telefonie (AsyncStorage): wybrany serwer, nick,
 * paleta kolorów, język i ręczny tryb offline (ekran Ustawień z projektu).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeServerUrl } from '@/api/client';
import { DEFAULT_DESK_PALETTE, parseDeskPalette, type DeskPaletteSetting } from '@/desk/theme/palette';
import { DEFAULT_LANGUAGE, isLanguage, type Language } from '@/i18n/translate';
import { DEFAULT_THEME, isThemeId, type ThemeId } from '@/theme/themes';

export const SETTINGS_KEY = 'app.settings.v1';

export const DEFAULT_TAILSCALE_SERVER_URL = 'http://100.118.238.112:8000';
export const FIXED_SERVER_URL =
  normalizeServerUrl(process.env.EXPO_PUBLIC_SERVER_URL ?? '') ?? DEFAULT_TAILSCALE_SERVER_URL;

export type Settings = {
  /** Adres serwera bez końcowego `/`, np. `http://192.168.1.10:8000`. */
  serverUrl: string | null;
  /** Nick do nagłówka `X-User` (bez logowania w MVP). */
  username: string | null;
  theme: ThemeId;
  language: Language;
  /** Ręcznie włączony tryb offline: ekrany wymagające serwera pokazują komunikat. */
  offline: boolean;
  /** Paleta widoku na PC (gotowy zestaw i własne poprawki kolorów). */
  deskPalette: DeskPaletteSetting;
};

export const DEFAULT_SETTINGS: Settings = {
  serverUrl: FIXED_SERVER_URL,
  username: null,
  theme: DEFAULT_THEME,
  language: DEFAULT_LANGUAGE,
  offline: false,
  deskPalette: DEFAULT_DESK_PALETTE,
};

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** Odczyt odporny na uszkodzone lub starsze dane: nieznane wartości dostają domyślne. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (typeof data !== 'object' || data === null) return { ...DEFAULT_SETTINGS };
  const d = data as Record<string, unknown>;
  return {
    serverUrl: FIXED_SERVER_URL,
    username: optionalString(d.username),
    theme: isThemeId(d.theme) ? d.theme : DEFAULT_THEME,
    language: isLanguage(d.language) ? d.language : DEFAULT_LANGUAGE,
    offline: d.offline === true,
    deskPalette: parseDeskPalette(d.deskPalette),
  };
}

export async function loadSettings(): Promise<Settings> {
  try {
    return parseSettings(await AsyncStorage.getItem(SETTINGS_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
