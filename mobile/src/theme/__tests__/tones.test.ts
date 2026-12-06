import { buttonTone, headingTone, toneColor } from '../tones';
import { THEME_IDS, THEMES } from '../themes';

describe('tony palety', () => {
  it('przycisk dostaje kolor według przeznaczenia', () => {
    expect(buttonTone('Dodaj do asortymentu')).toBe('accent');
    expect(buttonTone('Zapisz zmiany')).toBe('accent');
    expect(buttonTone('Usuń ogłoszenie')).toBe('red');
    expect(buttonTone('Tak, usuń')).toBe('red');
    expect(buttonTone('Napisz')).toBe('info');
    expect(buttonTone('Zapytaj AI Kaczkę')).toBe('info');
    expect(buttonTone('Edytuj')).toBe('accent');
  });

  it('nagłówek ma zawsze ten sam kolor i nagłówki używają kilku kolorów', () => {
    expect(headingTone('Usterki egzemplarza')).toBe(headingTone('Usterki egzemplarza'));
    const tones = new Set(['Dokumentacja', 'Kto ma', 'Instrukcje', 'Wycena / rynek', 'Usterki egzemplarza', 'Wygląd'].map(headingTone));
    expect(tones.size).toBeGreaterThan(1);
  });

  it('każda paleta ma czwarty kolor inny niż akcent', () => {
    for (const id of THEME_IDS) {
      const colors = THEMES[id].colors;
      expect(toneColor(colors, 'info')).toMatch(/^#[0-9a-f]{6}$/i);
      expect(colors.info).not.toBe(colors.accent);
    }
  });
});
