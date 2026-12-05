import {
  buildTimeline,
  CORNER_POSES,
  finalScene,
  initialScene,
  MAX_ANIMATED_EXTRAS,
  SPEECH_EXTRAS,
  SPEECH_PRESENT,
  SPEECH_SQUAWK,
  timelineDuration,
} from '../timeline';

describe('timeline skanera', () => {
  it('czas rośnie, a ostatnia klatka to podsumowanie zgodne ze stanem końcowym', () => {
    const frames = buildTimeline(4, 3);
    for (let i = 1; i < frames.length; i++) expect(frames[i].at).toBeGreaterThanOrEqual(frames[i - 1].at);
    const last = frames[frames.length - 1].state;
    expect(last.summary).toBe(true);
    expect(last.sackCount).toBe(7);
    expect(last).toEqual(finalScene(4, 3));
  });

  it('dymki z planu w kolejności', () => {
    const texts = buildTimeline(4, 2)
      .map((f) => f.state.speech?.text)
      .filter((t, i, all): t is string => !!t && t !== all[i - 1]);
    expect(texts).toEqual([SPEECH_PRESENT, SPEECH_SQUAWK, SPEECH_EXTRAS]);
  });

  it('kaczka wskazuje narożniki LG → PG → LD → PD, karta wyskakuje przy wskazaniu', () => {
    const frames = buildTimeline(4, 0);
    const pointing = frames.filter((f) => f.state.duck.kind === 'pose' && CORNER_POSES.includes(f.state.duck.pose));
    expect(pointing.map((f) => (f.state.duck.kind === 'pose' ? f.state.duck.pose : null))).toEqual([...CORNER_POSES]);
    pointing.forEach((f, i) => expect(f.state.cards[i]).toBe('shown'));
  });

  it('bez pozostałych części nie ma aktu 5', () => {
    const frames = buildTimeline(2, 0);
    expect(frames.some((f) => f.state.speech?.text === SPEECH_EXTRAS)).toBe(false);
    expect(frames[frames.length - 1].state.sackCount).toBe(2);
  });

  it('wiele pozostałych: część leci pojedynczo, reszta naraz, licznik się zgadza', () => {
    const frames = buildTimeline(4, 20);
    expect(initialScene(4, 20).extras).toHaveLength(MAX_ANIMATED_EXTRAS);
    expect(frames[frames.length - 1].state.sackCount).toBe(24);
    expect(timelineDuration(frames)).toBeLessThan(20_000);
  });

  it('worek: pojawia się przed zbieraniem, potem zoom', () => {
    const frames = buildTimeline(1, 0);
    const shown = frames.findIndex((f) => f.state.sack === 'shown');
    const inSack = frames.findIndex((f) => f.state.cards[0] === 'sack');
    const zoom = frames.findIndex((f) => f.state.sack === 'zoom');
    expect(shown).toBeGreaterThan(-1);
    expect(inSack).toBeGreaterThan(shown);
    expect(zoom).toBeGreaterThan(inSack);
  });
});
