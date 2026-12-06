import { parseInline, parseMarkdown } from '../markdown';

describe('parseInline', () => {
  it('dzieli tekst na zwykły i pogrubiony', () => {
    expect(parseInline('Wlutuj **L7805** na płytkę')).toEqual([
      { text: 'Wlutuj ', bold: false },
      { text: 'L7805', bold: true },
      { text: ' na płytkę', bold: false },
    ]);
  });

  it('niedomknięte gwiazdki zostają tekstem', () => {
    expect(parseInline('a **b')).toEqual([{ text: 'a **b', bold: false }]);
  });

  it('pusty tekst daje pustą listę', () => {
    expect(parseInline('')).toEqual([]);
  });
});

describe('parseMarkdown', () => {
  it('nagłówki, listy numerowane i punktowane jak w treści z backendu', () => {
    const blocks = parseMarkdown('## Co potrzebujesz\n- ATmega328P\n- DS3231\n\n## Kroki\n1. DS3231 przez I2C.\n2. **Wgraj** program.');
    expect(blocks).toEqual([
      { type: 'heading', level: 2, spans: [{ text: 'Co potrzebujesz', bold: false }] },
      { type: 'bullet', spans: [{ text: 'ATmega328P', bold: false }] },
      { type: 'bullet', spans: [{ text: 'DS3231', bold: false }] },
      { type: 'heading', level: 2, spans: [{ text: 'Kroki', bold: false }] },
      { type: 'ordered', number: '1', spans: [{ text: 'DS3231 przez I2C.', bold: false }] },
      {
        type: 'ordered',
        number: '2',
        spans: [
          { text: 'Wgraj', bold: true },
          { text: ' program.', bold: false },
        ],
      },
    ]);
  });

  it('kolejne linie tekstu łączy w akapit, pusta linia go kończy', () => {
    expect(parseMarkdown('pierwsza\ndruga\n\ntrzecia')).toEqual([
      { type: 'paragraph', spans: [{ text: 'pierwsza\ndruga', bold: false }] },
      { type: 'paragraph', spans: [{ text: 'trzecia', bold: false }] },
    ]);
  });

  it('obsługuje \\r\\n i pustą treść', () => {
    expect(parseMarkdown('# Tytuł\r\ntekst')).toEqual([
      { type: 'heading', level: 1, spans: [{ text: 'Tytuł', bold: false }] },
      { type: 'paragraph', spans: [{ text: 'tekst', bold: false }] },
    ]);
    expect(parseMarkdown('  \n\n')).toEqual([]);
  });

  it('pogrubienie na początku linii nie jest listą', () => {
    expect(parseMarkdown('**Uwaga:** gorące')[0]).toEqual({
      type: 'paragraph',
      spans: [
        { text: 'Uwaga:', bold: true },
        { text: ' gorące', bold: false },
      ],
    });
  });
});
