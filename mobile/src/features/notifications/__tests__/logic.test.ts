import {
  badgeLabel,
  countNew,
  highlightMarker,
  isNewer,
  nextSeen,
  notificationRoute,
  parseSeenStore,
  seenKey,
  shouldMarkSeen,
  type AppNotification,
} from '../logic';

function note(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 'message:5:harry',
    type: 'message',
    title: 'Nowa wiadomość',
    body: 'harry pisze w sprawie „Zasilacz”.',
    created_at: '2026-12-05T10:00:00',
    listing_id: 5,
    with_username: null,
    item_type: null,
    item_id: null,
    count: 1,
    ...overrides,
  };
}

describe('seenKey', () => {
  it('osobno dla serwera i nicka, bez nich brak klucza', () => {
    expect(seenKey('http://a:8000', 'harry')).toBe('http://a:8000|harry');
    expect(seenKey('http://a:8000', null)).toBeNull();
    expect(seenKey(null, 'harry')).toBeNull();
  });
});

describe('nowe powiadomienia', () => {
  const items = [
    note({ id: 'a', created_at: '2026-12-05T10:00:00' }),
    note({ id: 'b', created_at: '2026-12-04T10:00:00' }),
    note({ id: 'c', created_at: '2026-12-01T10:00:00' }),
  ];

  it('liczy tylko nowsze od znacznika', () => {
    expect(countNew(items, '2026-12-04T10:00:00')).toBe(1);
    expect(countNew(items, '2026-11-30T00:00:00')).toBe(3);
    expect(countNew(items, '2026-12-06T00:00:00')).toBe(0);
  });

  it('bez znacznika wszystko jest nowe, błędna data nie jest', () => {
    expect(countNew(items, null)).toBe(3);
    expect(isNewer('zła data', '2026-12-04T10:00:00')).toBe(false);
  });

  it('znaczek: pusty dla zera, 99+ powyżej 99', () => {
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(3)).toBe('3');
    expect(badgeLabel(120)).toBe('99+');
  });
});

describe('obejrzenie', () => {
  const items = [note({ created_at: '2026-12-05T10:00:00' })];
  const now = '2026-12-05T12:00:00';

  it('zapisuje przy pierwszym otwarciu i gdy są nowe', () => {
    expect(shouldMarkSeen(items, null, now)).toBe(true);
    expect(shouldMarkSeen(items, { seenAt: '2026-12-05T09:00:00', previousAt: null }, now)).toBe(true);
    expect(shouldMarkSeen(items, { seenAt: '2026-12-05T11:00:00', previousAt: null }, now)).toBe(false);
  });

  it('nie zapisuje drugi raz tego samego `now`', () => {
    const odd = [note({ created_at: '2026-12-06T10:00:00' })];
    expect(shouldMarkSeen(odd, { seenAt: now, previousAt: null }, now)).toBe(false);
  });

  it('poprzednie obejrzenie zostaje do wyróżniania kart', () => {
    const seen = { seenAt: '2026-12-05T09:00:00', previousAt: '2026-12-01T00:00:00' };
    const next = nextSeen(seen, now);
    expect(next).toEqual({ seenAt: now, previousAt: '2026-12-05T09:00:00' });
    // Przed zapisem wyróżniamy od `seenAt`, po zapisie od poprzedniego obejrzenia.
    expect(highlightMarker(items, seen, now)).toBe('2026-12-05T09:00:00');
    expect(highlightMarker(items, next, now)).toBe('2026-12-05T09:00:00');
    expect(highlightMarker(items, null, now)).toBeNull();
  });
});

describe('notificationRoute', () => {
  it('wiadomość: czat, `with` tylko dla wystawiającego', () => {
    expect(notificationRoute(note())).toEqual({ pathname: '/chat/[listingId]', params: { listingId: '5' } });
    expect(notificationRoute(note({ with_username: 'harry' }))).toEqual({
      pathname: '/chat/[listingId]',
      params: { listingId: '5', with: 'harry' },
    });
  });

  it('nowa oferta: ogłoszenie', () => {
    const n = note({ type: 'listing', listing_id: 44, item_type: 'component', item_id: 3 });
    expect(notificationRoute(n)).toEqual({ pathname: '/listing/[id]', params: { id: '44' } });
  });

  it('cena: komponent albo urządzenie', () => {
    const base = { type: 'price' as const, listing_id: null };
    expect(notificationRoute(note({ ...base, item_type: 'component', item_id: 7 }))).toEqual({
      pathname: '/component/[id]',
      params: { id: '7' },
    });
    expect(notificationRoute(note({ ...base, item_type: 'device', item_id: 9 }))).toEqual({
      pathname: '/device/[id]',
      params: { id: '9' },
    });
    expect(notificationRoute(note({ ...base }))).toBeNull();
  });
});

describe('parseSeenStore', () => {
  it('odrzuca uszkodzone dane i błędne wpisy', () => {
    expect(parseSeenStore(null)).toEqual({});
    expect(parseSeenStore('{zepsute')).toEqual({});
    expect(parseSeenStore('[1,2]')).toEqual({});
    const raw = JSON.stringify({
      ok: { seenAt: '2026-12-05T10:00:00', previousAt: null },
      bad: { seenAt: 5 },
    });
    expect(parseSeenStore(raw)).toEqual({ ok: { seenAt: '2026-12-05T10:00:00', previousAt: null } });
  });
});
