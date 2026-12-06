/** Kolory i fonty widoku PC z ustawień (paleta) — jedno miejsce dla wszystkich ekranów. */
import { useMemo } from 'react';

import { useSettings } from '@/settings/SettingsProvider';
import { FONT } from '@/theme/typography';

import { deskColors, type DeskColors } from './palette';

export const ICON_FONT = 'NerdSymbols';
/** Font napisu z logo (zakładki menu). */
export const BRAND_FONT = 'OctinSpraypaint';
export const DESK_FONT = FONT;

/** Wymiary z atrapy (gui/style.css). */
export const DESK = {
  navWidth: 320,
  headHeight: 66,
  pad: 30,
} as const;

export function useDesk(): DeskColors {
  const { settings } = useSettings();
  return useMemo(() => deskColors(settings.deskPalette), [settings.deskPalette]);
}
