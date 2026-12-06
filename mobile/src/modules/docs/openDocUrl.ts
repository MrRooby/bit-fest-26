/**
 * Otwieranie linków do dokumentacji (`doc_url`, `smd_lookup_url`, `manufacturer_doc_url`).
 *
 * `PLAN.md`: linki AllDatasheet tylko się otwiera (podgląd), bez pobierania PDF-ów.
 * Na Androidzie `expo-web-browser` otwiera Custom Tabs: przeglądarka w aplikacji, z jej ciasteczkami
 * i obsługą PDF, bez WebView i bez uprawnień. Gdy na telefonie nie ma przeglądarki obsługującej
 * Custom Tabs, link idzie do systemu (`Linking.openURL`).
 */
import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

export type OpenDocResult = 'opened' | 'invalid_url' | 'failed';

/** Tylko http(s). Odrzuca `javascript:`, `file:`, `intent:` i inne schematy z danych od użytkowników. */
export function isSafeDocUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(url.trim());
}

export async function openDocUrl(url: string | null | undefined): Promise<OpenDocResult> {
  if (!isSafeDocUrl(url)) return 'invalid_url';
  const target = url.trim();
  try {
    await WebBrowser.openBrowserAsync(target, { showTitle: true, enableDefaultShareMenuItem: true });
    return 'opened';
  } catch {
    try {
      await Linking.openURL(target);
      return 'opened';
    } catch {
      return 'failed';
    }
  }
}
