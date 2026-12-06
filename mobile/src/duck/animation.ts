/**
 * Animacje kaczki na wątku UI (react-native-reanimated): pętla klatek i „oddech”.
 * Pętle działają tylko, gdy `active` (ekran widoczny i brak ograniczenia ruchu w systemie).
 */
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import type { FrameStep } from './frames';

/** Zmiana klatki bez przejścia (czas 0) po odczekaniu `delayMs`. */
function setFrame(frame: number, delayMs: number) {
  const step = withTiming(frame, { duration: 0 });
  return delayMs > 0 ? withDelay(delayMs, step) : step;
}

/** Nieskończona pętla klatek. */
export function frameLoop(steps: readonly FrameStep[]) {
  const parts = steps.map((step, i) => setFrame(step.frame, i === 0 ? 0 : steps[i - 1].holdMs));
  const last = steps[steps.length - 1];
  // Ostatnia klatka też musi być widoczna przez swój czas, zanim pętla wróci na początek.
  parts.push(setFrame(last.frame, last.holdMs));
  return withRepeat(withSequence(...parts), -1, false);
}

/** Czy wolno teraz animować: ekran widoczny i system nie ogranicza ruchu. */
export function useMotionAllowed(): boolean {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  return focused && !reduced;
}

/**
 * Steruje klatką: pętla `steps`, gdy `active`, w przeciwnym razie statyczna `restFrame`.
 * `steps` przekazuj stabilne (useMemo albo stała).
 */
export function useFrameLoop(
  frame: SharedValue<number>,
  steps: readonly FrameStep[] | null,
  active: boolean,
  restFrame: number,
) {
  useEffect(() => {
    if (!active || !steps || steps.length === 0) {
      cancelAnimation(frame);
      frame.set(restFrame);
      return;
    }
    frame.set(frameLoop(steps));
    return () => cancelAnimation(frame);
  }, [frame, steps, active, restFrame]);
}

/** Lekki oddech (kołysanie w pionie i skala), zatrzymany, gdy `active` jest fałszywe. */
export function useBreathStyle(active: boolean, periodMs = 1700, amplitude = 1) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(t);
      t.set(withTiming(0, { duration: 200 }));
      return;
    }
    t.set(withRepeat(withTiming(1, { duration: periodMs, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(t);
  }, [active, periodMs, t]);
  return useAnimatedStyle(() => ({
    transform: [{ translateY: -3 * amplitude * t.get() }, { scaleY: 1 + 0.025 * amplitude * t.get() }],
  }));
}
