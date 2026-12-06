import { deskLayout, deskStatus, isWideLayout, kpiText, listingHead, listingTone, WIDE_MIN_WIDTH } from '../logic';

describe('szeroki układ', () => {
  it('przełącza się od 1024 px', () => {
    expect(isWideLayout(WIDE_MIN_WIDTH - 1)).toBe(false);
    expect(isWideLayout(WIDE_MIN_WIDTH)).toBe(true);
    expect(deskLayout(412)).toBeNull();
    expect(deskLayout(1023)).toBeNull();
  });

  it('panel boczny ma szerokość w granicach', () => {
    expect(deskLayout(1024)?.panelWidth).toBe(300);
    expect(deskLayout(1440)?.panelWidth).toBe(346);
    expect(deskLayout(2560)?.panelWidth).toBe(360);
  });

  it('lewy pasek jest szerszy na dużych ekranach', () => {
    expect(deskLayout(1024)?.navWidth).toBe(176);
    expect(deskLayout(1440)?.navWidth).toBe(210);
  });
});

describe('telemetria', () => {
  it('stan połączenia', () => {
    expect(deskStatus({ offline: true, isError: true, isSuccess: false }).tone).toBe('warn');
    expect(deskStatus({ offline: true, isError: false, isSuccess: true }).label).toContain('offline');
    expect(deskStatus({ offline: false, isError: true, isSuccess: false }).label).toContain('Brak połączenia');
    expect(deskStatus({ offline: false, isError: false, isSuccess: true }).tone).toBe('ok');
    expect(deskStatus({ offline: false, isError: false, isSuccess: false }).tone).toBe('normal');
  });

  it('wartość KPI', () => {
    expect(kpiText(12)).toBe('12');
    expect(kpiText(0)).toBe('0');
    expect(kpiText(undefined)).toBe('—');
    expect(kpiText(null)).toBe('—');
  });
});

describe('ogłoszenia w panelu', () => {
  it('nagłówek z typem i ceną', () => {
    expect(listingHead({ type: 'sell', price: 450, sold_price: null })).toBe('■ Sprzedam · 450 zł');
    expect(listingHead({ type: 'give', price: null, sold_price: null })).toBe('■ Oddam · Oddam');
    expect(listingHead({ type: 'seek', price: null, sold_price: null })).toBe('◆ Szukam · Szukam');
    expect(listingHead({ type: 'trade', price: null, sold_price: null })).toBe('▲ Wymienię · Wymienię');
  });

  it('kolor nagłówka', () => {
    expect(listingTone('give')).toBe('ok');
    expect(listingTone('seek')).toBe('warn');
    expect(listingTone('sell')).toBe('normal');
    expect(listingTone('trade')).toBe('normal');
  });
});
