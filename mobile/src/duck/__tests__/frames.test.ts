import {
  alternateSteps,
  chatterSteps,
  DUCK_POSES,
  loopDurationMs,
  poseIndex,
  TILE_FRAMES,
  tileLoopSteps,
  walkSteps,
} from '../frames';

describe('pozy kaczki', () => {
  it('zawiera wszystkie 12 sprite’ów bez powtórzeń', () => {
    expect(DUCK_POSES).toHaveLength(12);
    expect(new Set(DUCK_POSES).size).toBe(12);
  });

  it('poseIndex zgłasza brak pozy', () => {
    expect(poseIndex(TILE_FRAMES, 'talk_open')).toBe(1);
    expect(() => poseIndex(TILE_FRAMES, 'push')).toThrow();
  });
});

describe('pętle klatek', () => {
  it('kłapanie dziobem: otwarty i zamknięty', () => {
    const frames = ['idle_closed', 'talk_open'] as const;
    expect(chatterSteps(frames, 100)).toEqual([
      { frame: 1, holdMs: 100 },
      { frame: 0, holdMs: 100 },
    ]);
  });

  it('chód to cztery kolejne klatki walk', () => {
    expect(walkSteps(DUCK_POSES).map((s) => DUCK_POSES[s.frame])).toEqual(['walk_0', 'walk_1', 'walk_2', 'walk_3']);
  });

  it('naprzemienne pozy', () => {
    const steps = alternateSteps(DUCK_POSES, 'gather', 'talk_open', 145);
    expect(steps.map((s) => DUCK_POSES[s.frame])).toEqual(['gather', 'talk_open']);
  });

  it('pętla kafelka jest spokojna i zaczyna od zamkniętego dziobu', () => {
    const steps = tileLoopSteps();
    expect(TILE_FRAMES[steps[0].frame]).toBe('idle_closed');
    expect(TILE_FRAMES[steps[steps.length - 1].frame]).toBe('idle_closed');
    expect(loopDurationMs(steps)).toBeGreaterThan(6000);
    expect(steps.every((s) => s.frame >= 0 && s.frame < TILE_FRAMES.length && s.holdMs > 0)).toBe(true);
  });
});
