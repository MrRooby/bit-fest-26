/** Domyślny serwer na PC: `EXPO_PUBLIC_DEFAULT_SERVER` albo backend na tym samym hoście, port 8000. */
import { Platform } from 'react-native';

import { normalizeServerUrl } from '@/api/client';

export function defaultDeskServer(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_DEFAULT_SERVER;
  if (fromEnv) return normalizeServerUrl(fromEnv);
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return normalizeServerUrl(`${window.location.protocol}//${window.location.hostname}:8000`);
  }
  return null;
}
