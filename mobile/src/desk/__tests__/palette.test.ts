import { alpha, deskColors, parseDeskPalette, PRESETS } from '../theme/palette';

describe('paleta PC', () => {
  it('liczy przezroczystości z koloru', () => {
    expect(alpha('#FF963F', 0.5)).toBe('rgba(255, 150, 63, 0.5)');
  });

  it('bierze kolory z zestawu i nadpisuje własnymi', () => {
    const c = deskColors({ preset: 'nostromo', custom: { primary: '#000000' } });
    expect(c.bg).toBe(PRESETS.nostromo.colors.bg);
    expect(c.accent).toBe('#000000');
    expect(c.types.sell).toBe('#000000');
    expect(c.types.seek).toBe(PRESETS.nostromo.colors.info);
  });

  it('Halloween Glow ma własny kolor „szukam” i napis na nim', () => {
    const c = deskColors({ preset: 'halloween', custom: {} });
    expect(c.types.seek).toBe('#3D1A3D');
    expect(c.seekInk).toBe('#FFB627');
  });

  it('odrzuca złe dane', () => {
    expect(parseDeskPalette('x')).toEqual({ preset: 'nostromo', custom: {} });
    expect(parseDeskPalette({ preset: 'neon', custom: { bg: '#12' } })).toEqual({ preset: 'nostromo', custom: {} });
  });
});
