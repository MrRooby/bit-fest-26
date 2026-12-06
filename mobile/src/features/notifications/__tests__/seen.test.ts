import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadSeen, saveSeen, SEEN_KEY } from '../seen';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- oficjalny mock biblioteki
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('zapis obejrzenia', () => {
  it('osobno dla każdej pary serwer + nick', async () => {
    await saveSeen('http://a|harry', { seenAt: '2026-12-05T10:00:00', previousAt: null });
    await saveSeen('http://b|harry', { seenAt: '2026-12-04T10:00:00', previousAt: null });
    expect(await loadSeen('http://a|harry')).toEqual({ seenAt: '2026-12-05T10:00:00', previousAt: null });
    expect(await loadSeen('http://b|harry')).toEqual({ seenAt: '2026-12-04T10:00:00', previousAt: null });
    expect(await loadSeen('http://a|salaan')).toBeNull();
  });

  it('uszkodzony zapis nie blokuje odczytu ani zapisu', async () => {
    await AsyncStorage.setItem(SEEN_KEY, '{zepsute');
    expect(await loadSeen('http://a|harry')).toBeNull();
    await saveSeen('http://a|harry', { seenAt: '2026-12-05T10:00:00', previousAt: null });
    expect(await loadSeen('http://a|harry')).toEqual({ seenAt: '2026-12-05T10:00:00', previousAt: null });
  });
});
