import { DEFAULT_SETTINGS, FIXED_SERVER_URL, parseSettings } from '../settings';

// jest.mock jest przenoszony przez babel-jest przed importy.
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('parseSettings', () => {
  it('daje domyślne przy braku lub uszkodzeniu danych', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{zepsute')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
  });

  it('czyta zapisane wartości i zawsze wymusza stały adres serwera', () => {
    const raw = JSON.stringify({
      serverUrl: 'http://192.168.1.10:8000',
      username: 'mrrooby',
      theme: 'mocha',
      language: 'szl',
      offline: true,
      deskPalette: { preset: 'halloween', custom: { text: '#ffffff', bg: 'zły' } },
    });
    expect(parseSettings(raw)).toEqual({
      serverUrl: FIXED_SERVER_URL,
      username: 'mrrooby',
      theme: 'mocha',
      language: 'szl',
      offline: true,
      deskPalette: { preset: 'halloween', custom: { text: '#FFFFFF' } },
    });
  });

  it('zastępuje nieznane wartości domyślnymi', () => {
    const raw = JSON.stringify({ serverUrl: '', username: 5, theme: 'neon', language: 'de', offline: 'tak', deskPalette: { preset: 'neon' } });
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });
});
