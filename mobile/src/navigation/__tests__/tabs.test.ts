import { tabForPath } from '../tabs';

describe('tabForPath', () => {
  it('ekran główny zakładki ją podświetla', () => {
    expect(tabForPath('/market', 'catalog')).toBe('market');
    expect(tabForPath('/profile/', 'catalog')).toBe('profile');
  });

  it('inne ekrany zostawiają poprzednią zakładkę', () => {
    expect(tabForPath('/', 'stock')).toBe('stock');
    expect(tabForPath('/component/12', 'market')).toBe('market');
    expect(tabForPath('/settings', 'community')).toBe('community');
  });
});
