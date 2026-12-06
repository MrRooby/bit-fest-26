import { TABS, tabForPath } from '../tabs';

describe('TABS', () => {
  it('używa spójnych nazw zakładek z widokiem PC', () => {
    expect(TABS.map((t) => [t.id, t.label])).toEqual([
      ['market', 'Market'],
      ['stock', 'Inventory'],
      ['crafting', 'Crafting'],
      ['catalog', 'Katalog'],
      ['forum', 'Forum'],
    ]);
  });
});

describe('tabForPath', () => {
  it('mapuje główne ekrany zakładek', () => {
    expect(tabForPath('/market')).toBe('market');
    expect(tabForPath('/stock')).toBe('stock');
    expect(tabForPath('/crafting')).toBe('crafting');
    expect(tabForPath('/catalog')).toBe('catalog');
    expect(tabForPath('/forum')).toBe('forum');
  });

  it('mapuje ekrany szczegółów i podstrony zakładek', () => {
    expect(tabForPath('/listing/5')).toBe('market');
    expect(tabForPath('/conversations')).toBe('market');
    expect(tabForPath('/stock/add')).toBe('stock');
    expect(tabForPath('/instruction/9')).toBe('crafting');
    expect(tabForPath('/component/12')).toBe('catalog');
    expect(tabForPath('/device/4')).toBe('catalog');
    expect(tabForPath('/community')).toBe('forum');
    expect(tabForPath('/thread/3')).toBe('forum');
    expect(tabForPath('/chat/7')).toBe('forum');
  });

  it('zwraca null dla ekranów spoza zakładek i nieznanych ścieżek', () => {
    expect(tabForPath('/')).toBeNull();
    expect(tabForPath('/profile/')).toBeNull();
    expect(tabForPath('/leaderboard')).toBeNull();
    expect(tabForPath('/person/anna')).toBeNull();
    expect(tabForPath('/scanner')).toBeNull();
    expect(tabForPath('/duck-chat')).toBeNull();
    expect(tabForPath('/notifications')).toBeNull();
    expect(tabForPath('/settings')).toBeNull();
    expect(tabForPath('/downloads')).toBeNull();
    expect(tabForPath('/dev-camera')).toBeNull();
    expect(tabForPath('/nieznana-trasa')).toBeNull();
  });
});
