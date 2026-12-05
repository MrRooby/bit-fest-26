/**
 * Czas ostatniego obejrzenia powiadomień w telefonie (AsyncStorage), osobno dla każdej pary
 * serwer + nick. Znaczniki to czas bazy z pola `now` odpowiedzi, a nie zegar telefonu.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseSeenStore, type SeenState } from './logic';

export const SEEN_KEY = 'app.notificationsSeen.v1';

export async function loadSeen(key: string): Promise<SeenState | null> {
  try {
    return parseSeenStore(await AsyncStorage.getItem(SEEN_KEY))[key] ?? null;
  } catch {
    return null;
  }
}

export async function saveSeen(key: string, state: SeenState): Promise<void> {
  const all = parseSeenStore(await AsyncStorage.getItem(SEEN_KEY));
  all[key] = state;
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(all));
}
