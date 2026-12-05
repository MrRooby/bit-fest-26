import { bboxToViewRect, containRect, hitTest } from '../overlayGeometry';

describe('containRect', () => {
  it('zdjęcie poziome w pionowym widoku: pasy u góry i u dołu', () => {
    expect(containRect({ width: 1600, height: 1200 }, { width: 400, height: 600 })).toEqual({
      left: 0,
      top: 150,
      width: 400,
      height: 300,
    });
  });

  it('zdjęcie pionowe w poziomym widoku: pasy po bokach', () => {
    expect(containRect({ width: 1200, height: 1600 }, { width: 800, height: 400 })).toEqual({
      left: 250,
      top: 0,
      width: 300,
      height: 400,
    });
  });

  it('zerowe wymiary (widok jeszcze niezmierzony)', () => {
    expect(containRect({ width: 1600, height: 1200 }, { width: 0, height: 0 }).width).toBe(0);
  });
});

describe('bboxToViewRect', () => {
  const image = { left: 0, top: 150, width: 400, height: 300 };

  it('przelicza ramkę z przykładu A kontraktu', () => {
    expect(bboxToViewRect({ x: 0.34, y: 0.48, w: 0.18, h: 0.11 }, image)).toEqual({
      left: expect.closeTo(136, 5),
      top: expect.closeTo(294, 5),
      width: expect.closeTo(72, 5),
      height: expect.closeTo(33, 5),
    });
  });

  it('przycina ramkę wystającą poza zdjęcie', () => {
    expect(bboxToViewRect({ x: 0.9, y: -0.1, w: 0.3, h: 0.2 }, image)).toEqual({
      left: expect.closeTo(360, 5),
      top: 150,
      width: expect.closeTo(40, 5),
      height: expect.closeTo(30, 5),
    });
  });

  it('ramka całkowicie poza zdjęciem → null', () => {
    expect(bboxToViewRect({ x: 1.2, y: 0.5, w: 0.1, h: 0.1 }, image)).toBeNull();
  });
});

describe('hitTest', () => {
  const big = { left: 0, top: 0, width: 100, height: 100 };
  const small = { left: 40, top: 40, width: 10, height: 10 };

  it('wybiera najmniejszą ramkę pod palcem', () => {
    expect(hitTest({ x: 45, y: 45 }, [big, small])).toBe(1);
    expect(hitTest({ x: 5, y: 5 }, [big, small])).toBe(0);
  });

  it('pomija null i zwraca null poza ramkami', () => {
    expect(hitTest({ x: 500, y: 500 }, [null, big])).toBeNull();
  });
});
