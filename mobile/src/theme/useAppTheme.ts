import { useSettings } from '@/settings/SettingsProvider';

import { THEMES, type Theme } from './themes';

/** Bieżąca paleta z Ustawień. */
export function useAppTheme(): Theme {
  const { settings } = useSettings();
  return THEMES[settings.theme];
}
