import { countsLabel, docLinks, formatBytes, formatSyncDate, likePattern, syncSince } from '../logic';
import type { PackageState } from '../types';

const state: PackageState = {
  name: 'catalog',
  serverUrl: 'http://a:8000',
  cursor: '2026-12-05T21:00:00',
  syncedAt: 0,
  withImages: false,
  counts: { components: 217, devices: 1, device_components: 22, images: 5 },
  bytes: 0,
};

describe('syncSince', () => {
  it('bez paczki pobiera całość', () => {
    expect(syncSince(null, 'http://a:8000', false)).toBeNull();
  });
  it('ta sama paczka: przyrost od cursor', () => {
    expect(syncSince(state, 'http://a:8000', false)).toBe('2026-12-05T21:00:00');
  });
  it('inny serwer albo zmiana zdjęć: całość', () => {
    expect(syncSince(state, 'http://b:8000', false)).toBeNull();
    expect(syncSince(state, 'http://a:8000', true)).toBeNull();
  });
});

describe('formatowanie', () => {
  it('formatBytes', () => {
    expect(formatBytes(850)).toBe('850 B');
    expect(formatBytes(124_496)).toBe('122 KB');
    expect(formatBytes(1_337_654)).toBe('1,3 MB');
  });
  it('formatSyncDate', () => {
    expect(formatSyncDate(new Date(2026, 11, 5, 9, 7).getTime())).toBe('5.12.2026 09:07');
  });
  it('countsLabel z odmianą', () => {
    expect(countsLabel(state)).toBe('217 komponentów · 1 urządzenie · 22 powiązania');
    expect(countsLabel({ ...state, withImages: true })).toBe('217 komponentów · 1 urządzenie · 22 powiązania · 5 zdjęć');
    expect(countsLabel({ ...state, name: 'instructions', counts: { instructions: 3 } })).toBe('3 instrukcje');
  });
});

describe('pomocnicze', () => {
  it('likePattern ucieka znaki specjalne', () => {
    expect(likePattern('a_b%c\\')).toBe('%a\\_b\\%c\\\\%');
  });
  it('docLinks: producent, potem AllDatasheet', () => {
    expect(docLinks('https://m', 'https://a')).toEqual([
      { source: 'manufacturer', url: 'https://m' },
      { source: 'alldatasheet', url: 'https://a' },
    ]);
    expect(docLinks(null, ' ')).toEqual([]);
  });
});
