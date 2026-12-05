/** Zapytania do wybranego serwera z nickiem z Ustawień. */
import { useCallback } from 'react';

import { useSettings } from '@/settings/SettingsProvider';

import { apiRequest, type RequestOptions } from './client';

export function useApi() {
  const { settings } = useSettings();
  const { serverUrl, username } = settings;
  return useCallback(
    <T>(path: string, options: RequestOptions = {}): Promise<T> => {
      if (!serverUrl) return Promise.reject(new Error('Nie wybrano serwera.'));
      return apiRequest<T>(serverUrl, path, { username, ...options });
    },
    [serverUrl, username],
  );
}
