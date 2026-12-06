import { TABS, tabForPath } from '../tabs';

describe('TABS', () => {
  it('używa spójnych nazw zakładek z widokiem PC', () => {
    expect(TABS.map((t) => [t.id, t.label])).toEqual([
      ['catalog', 'Katalog'],
      ['stock', 'Inventory'],
      ['market', 'Market'],
      ['community', 'Społeczność'],
      ['profile', 'Profil'],
    ]);
  });
});

describe('tabForPath', () => {
  it('mapuje główne ekrany zakładek', () => {
    expect(tabForPath('/catalog')).toBe('catalog');
    expect(tabForPath('/stock')).toBe('stock');
    expect(tabForPath('/market')).toBe('market');
    expect(tabForPath('/community')).toBe('community');
    expect(tabForPath('/profile/')).toBe('profile');
  });

  it('mapuje ekrany szczegółów i podstrony zakładek', () => {
    expect(tabForPath('/component/12')).toBe('catalog');
    expect(tabForPath('/device/4')).toBe('catalog');
    expect(tabForPath('/instruction/9')).toBe('catalog');
    expect(tabForPath('/stock/add')).toBe('stock');
    expect(tabForPath('/listing/5')).toBe('market');
    expect(tabForPath('/thread/3')).toBe('community');
    expect(tabForPath('/chat/7')).toBe('community');
    expect(tabForPath('/leaderboard')).toBe('profile');
    expect(tabForPath('/person/anna')).toBe('profile');
  });

  it('zwraca null dla ekranów spoza zakładek i nieznanych ścieżek', () => {
    expect(tabForPath('/')).toBeNull();
    expect(tabForPath('/scanner')).toBeNull();
    expect(tabForPath('/duck-chat')).toBeNull();
    expect(tabForPath('/notifications')).toBeNull();
    expect(tabForPath('/settings')).toBeNull();
    expect(tabForPath('/downloads')).toBeNull();
    expect(tabForPath('/dev-camera')).toBeNull();
    expect(tabForPath('/nieznana-trasa')).toBeNull();
  });
});
