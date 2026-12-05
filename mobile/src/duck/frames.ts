/**
 * Pozy kaczki i pętle klatek (czysta logika, testowana w Jest).
 * Pętla to lista kroków „pokaż klatkę i trzymaj przez holdMs”, odtwarzana w kółko.
 */

export const DUCK_POSES = [
  'walk_0',
  'walk_1',
  'walk_2',
  'walk_3',
  'push',
  'idle_closed',
  'talk_open',
  'point_tl',
  'point_tr',
  'point_bl',
  'point_br',
  'gather',
] as const;

export type DuckPose = (typeof DUCK_POSES)[number];

export type FrameStep = { frame: number; holdMs: number };

/** Tempo kłapania dziobem jak w wersji webowej (`startDuckChatter`). */
export const CHATTER_MS = 145;
/** Tempo kroku przy chodzie. */
export const WALK_MS = 115;

/** Indeks pozy w liście klatek; brak pozy to błąd programisty. */
export function poseIndex(frames: readonly DuckPose[], pose: DuckPose): number {
  const index = frames.indexOf(pose);
  if (index < 0) throw new Error(`Brak pozy ${pose} w klatkach.`);
  return index;
}

/** Kłapanie dziobem: otwarty, zamknięty. */
export function chatterSteps(frames: readonly DuckPose[], ms = CHATTER_MS): FrameStep[] {
  return [
    { frame: poseIndex(frames, 'talk_open'), holdMs: ms },
    { frame: poseIndex(frames, 'idle_closed'), holdMs: ms },
  ];
}

/** Jeden cykl chodu walk_0..3. */
export function walkSteps(frames: readonly DuckPose[], ms = WALK_MS): FrameStep[] {
  return (['walk_0', 'walk_1', 'walk_2', 'walk_3'] as const).map((pose) => ({
    frame: poseIndex(frames, pose),
    holdMs: ms,
  }));
}

/** Naprzemiennie dwie pozy (np. skrzek: gather / talk_open). */
export function alternateSteps(frames: readonly DuckPose[], a: DuckPose, b: DuckPose, ms: number): FrameStep[] {
  return [
    { frame: poseIndex(frames, a), holdMs: ms },
    { frame: poseIndex(frames, b), holdMs: ms },
  ];
}

/** Klatki kafelka na Home. */
export const TILE_FRAMES: readonly DuckPose[] = ['idle_closed', 'talk_open', 'walk_0', 'walk_1', 'walk_2', 'walk_3'];

/**
 * Spokojna pętla kafelka (ok. 9 s): cisza, kłapnięcie dziobem, cisza, dwa kroki w miejscu.
 */
export function tileLoopSteps(): FrameStep[] {
  const idle = poseIndex(TILE_FRAMES, 'idle_closed');
  return [
    { frame: idle, holdMs: 2600 },
    ...chatterSteps(TILE_FRAMES, 160),
    ...chatterSteps(TILE_FRAMES, 160),
    { frame: idle, holdMs: 2800 },
    ...walkSteps(TILE_FRAMES, 150),
    ...walkSteps(TILE_FRAMES, 150),
    { frame: idle, holdMs: 1400 },
  ];
}

export function loopDurationMs(steps: readonly FrameStep[]): number {
  return steps.reduce((sum, step) => sum + step.holdMs, 0);
}
