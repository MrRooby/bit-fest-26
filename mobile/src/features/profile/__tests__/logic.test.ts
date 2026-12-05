import { formatDay, formatNumber, initial, isMe, levelLabel, levelPointsLine, pointActionLabel, pointEventLine } from '../logic';

describe('profil', () => {
  it('nazwy akcji punktowanych po polsku', () => {
    expect(pointActionLabel('instruction_added')).toBe('instrukcja');
    expect(pointActionLabel('item_bought')).toBe('zakup');
    expect(pointActionLabel('forum_post_added')).toBe('post');
    expect(pointActionLabel('nowa_akcja')).toBe('nowa_akcja');
  });

  it('linia historii punktów jak w projekcie', () => {
    expect(pointEventLine({ action: 'doc_added', points: 3 })).toBe('+3 · dokumentacja');
  });

  it('poziom i punkty', () => {
    expect(levelLabel(4)).toBe('Poziom 04');
    expect(levelLabel(12)).toBe('Poziom 12');
    expect(formatNumber(1280)).toBe('1 280');
    expect(formatNumber(1234567)).toBe('1 234 567');
    expect(levelPointsLine({ level: 4, points: 1280 })).toBe('Poziom 04 · 1 280 punktów');
    expect(levelPointsLine({ level: 1, points: 1 })).toBe('Poziom 01 · 1 punkt');
    expect(levelPointsLine({ level: 1, points: 67 })).toBe('Poziom 01 · 67 punktów');
    expect(levelPointsLine({ level: 1, points: 22 })).toBe('Poziom 01 · 22 punkty');
  });

  it('data bez strefy jako UTC', () => {
    expect(formatDay('2026-12-05T12:00:00')).toBe('5.12.2026');
    expect(formatDay('zła data')).toBe('');
  });

  it('inicjał i własny wiersz rankingu', () => {
    expect(initial('mrrooby')).toBe('M');
    expect(initial(' ')).toBe('?');
    expect(isMe({ username: 'MrRooby' }, 'mrrooby')).toBe(true);
    expect(isMe({ username: 'harry' }, null)).toBe(false);
  });
});
