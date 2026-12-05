import { useCallback } from 'react';

import { useSettings } from '@/settings/SettingsProvider';

import { translate } from './translate';

/** `t('Polski tekst')` zwraca tekst w języku z Ustawień. */
export function useT(): (text: string) => string {
  const { settings } = useSettings();
  const language = settings.language;
  return useCallback((text: string) => translate(text, language), [language]);
}
