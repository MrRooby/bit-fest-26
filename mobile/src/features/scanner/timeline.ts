/**
 * Scenariusz animacji skanera (duck-demo/SCREEN_PLAN.md, akty 2–7) jako lista klatek kluczowych.
 * Każda klatka to pełny stan sceny od chwili `at` (ms od wyniku analizy). Akt 1 (zdjęcie
 * i belka skanowania) trwa, dopóki serwer analizuje zdjęcie, i nie jest częścią tej listy.
 */
import type { DuckPose } from '@/duck/frames';

export const SPEECH_PRESENT = 'Dzięki za zdjęcie. Oto kilka najcenniejszych komponentów, które na nim zauważyliśmy';
export const SPEECH_SQUAWK = 'ZRÓBMY TERAZ PODSUMOWANIE!';
export const SPEECH_EXTRAS = 'Wrzućmy pozostałe z Twojego zdjęcia';

/** Narożniki w kolejności wskazywania: LG → PG → LD → PD. */
export const CORNER_POSES: readonly DuckPose[] = ['point_tl', 'point_tr', 'point_bl', 'point_br'];

/** Ile pozostałych części leci do worka pojedynczo; resztę kaczka wrzuca naraz. */
export const MAX_ANIMATED_EXTRAS = 5;

export type DuckSpot = 'offscreen' | 'near' | 'push' | 'stand' | 'gather';
export type DuckAction = { kind: 'walk' } | { kind: 'talk' } | { kind: 'squawk' } | { kind: 'pose'; pose: DuckPose };
export type CardSlot = 'hidden' | 'shown' | 'hand' | 'sack';

export type SceneState = {
  photo: 'center' | 'aside' | 'gone';
  duckSpot: DuckSpot;
  duckVisible: boolean;
  duck: DuckAction;
  speech: { text: string; squawk: boolean } | null;
  cards: CardSlot[];
  extras: CardSlot[];
  sack: 'hidden' | 'shown' | 'zoom';
  sackCount: number;
  summary: boolean;
};

export type Keyframe = { at: number; state: SceneState };

const IDLE: DuckAction = { kind: 'pose', pose: 'idle_closed' };

export function initialScene(top: number, extras: number): SceneState {
  return {
    photo: 'center',
    duckSpot: 'offscreen',
    duckVisible: true,
    duck: { kind: 'walk' },
    speech: null,
    cards: Array<CardSlot>(Math.max(0, top)).fill('hidden'),
    extras: Array<CardSlot>(Math.min(Math.max(0, extras), MAX_ANIMATED_EXTRAS)).fill('hidden'),
    sack: 'hidden',
    sackCount: 0,
    summary: false,
  };
}

/** Stan końcowy: wnętrze worka z podsumowaniem (po „Pomiń” albo przy ograniczonym ruchu). */
export function finalScene(top: number, extras: number): SceneState {
  const start = initialScene(top, extras);
  return {
    ...start,
    photo: 'gone',
    duckSpot: 'gather',
    duckVisible: false,
    duck: IDLE,
    cards: start.cards.map(() => 'sack'),
    extras: start.extras.map(() => 'sack'),
    sack: 'zoom',
    sackCount: Math.max(0, top) + Math.max(0, extras),
    summary: true,
  };
}

function replaceAt<T>(list: readonly T[], index: number, value: T): T[] {
  return list.map((v, i) => (i === index ? value : v));
}

export function buildTimeline(top: number, extras: number): Keyframe[] {
  const frames: Keyframe[] = [];
  let t = 0;
  let s = initialScene(top, extras);
  const set = (patch: Partial<SceneState>) => {
    s = { ...s, ...patch };
    frames.push({ at: t, state: s });
  };
  const wait = (ms: number) => {
    t += ms;
  };

  // Akt 2: kaczka wchodzi robotycznym krokiem i przesuwa zdjęcie na bok.
  set({ duckSpot: 'near' });
  wait(900);
  set({ duckSpot: 'push', duck: { kind: 'pose', pose: 'push' }, photo: 'aside' });
  wait(780);

  // Akt 3: dymek i najcenniejsze części z narożników.
  set({ duckSpot: 'stand', duck: { kind: 'talk' }, speech: { text: SPEECH_PRESENT, squawk: false } });
  wait(620);
  for (let i = 0; i < s.cards.length; i++) {
    set({ duck: { kind: 'pose', pose: CORNER_POSES[i % CORNER_POSES.length] }, cards: replaceAt(s.cards, i, 'shown') });
    wait(680);
    set({ duck: IDLE });
    wait(200);
  }
  wait(900);

  // Akt 4: skrzek i zbieranie do worka.
  set({ sack: 'shown', duckSpot: 'gather', duck: { kind: 'squawk' }, speech: { text: SPEECH_SQUAWK, squawk: true } });
  wait(500);
  for (let i = 0; i < s.cards.length; i++) {
    set({ cards: replaceAt(s.cards, i, 'hand') });
    wait(240);
    set({ cards: replaceAt(s.cards, i, 'sack'), sackCount: s.sackCount + 1 });
    wait(200);
  }
  set({ duck: IDLE });

  // Akt 5: pozostałe części ze zdjęcia.
  if (extras > 0) {
    wait(350);
    set({ speech: { text: SPEECH_EXTRAS, squawk: false } });
    for (let j = 0; j < s.extras.length; j++) {
      set({ extras: replaceAt(s.extras, j, 'shown'), duck: { kind: 'pose', pose: 'talk_open' } });
      wait(280);
      set({ extras: replaceAt(s.extras, j, 'hand'), duck: { kind: 'pose', pose: 'gather' } });
      wait(300);
      set({ extras: replaceAt(s.extras, j, 'sack'), sackCount: s.sackCount + 1, duck: IDLE });
      wait(220);
    }
    const rest = extras - s.extras.length;
    if (rest > 0) {
      set({ duck: { kind: 'pose', pose: 'gather' }, sackCount: s.sackCount + rest });
      wait(400);
      set({ duck: IDLE });
    }
  }

  // Akt 6: worek na cały ekran.
  wait(300);
  set({ photo: 'gone', speech: null });
  wait(300);
  set({ duckVisible: false, sack: 'zoom' });
  wait(750);

  // Akt 7: podsumowanie.
  set({ summary: true });
  return frames;
}

export function timelineDuration(frames: readonly Keyframe[]): number {
  return frames.length ? frames[frames.length - 1].at : 0;
}
