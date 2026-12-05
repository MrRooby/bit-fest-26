/**
 * Ekran ładowania startowego („Tuptanie”): animowana kaczka ze sprite’ów,
 * płynnie wygaszana przez 250 ms po załadowaniu ustawień i fontów.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { useFrameLoop } from './animation';
import { DuckSprite } from './DuckSprite';
import { poseIndex, TILE_FRAMES, walkSteps } from './frames';

type Props = { visible: boolean };

const IDLE = poseIndex(TILE_FRAMES, 'idle_closed');

export function LoadingDuck({ visible }: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  // LoadingDuck działa w głównym layoucie poza ekranami nawigacji, więc bez useIsFocused().
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) {
    setMounted(true);
  }

  const opacity = useSharedValue(visible ? 1 : 0);
  const tilt = useSharedValue(0);
  const frame = useSharedValue(IDLE);
  const steps = useMemo(() => walkSteps(TILE_FRAMES), []);
  const animate = visible && !reduced;

  useFrameLoop(frame, steps, animate, IDLE);

  useEffect(() => {
    if (visible) {
      cancelAnimation(opacity);
      opacity.set(1);
      return;
    }
    if (reduced) {
      cancelAnimation(opacity);
      opacity.set(0);
      return;
    }
    opacity.set(withTiming(0, { duration: 250 }));
    const timer = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(timer);
  }, [visible, reduced, opacity]);

  useEffect(() => {
    if (!animate) {
      cancelAnimation(tilt);
      tilt.set(0);
      return;
    }
    tilt.set(-1);
    tilt.set(withRepeat(withTiming(1, { duration: 360, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(tilt);
  }, [animate, tilt]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const waddleStyle = useAnimatedStyle(() => {
    const value = tilt.get();
    return {
      transform: [{ translateY: -10 * Math.abs(value) }, { rotate: `${value * 7}deg` }],
    };
  });

  if (!visible && (!mounted || reduced)) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.container, { backgroundColor: colors.bg }, fadeStyle]}
    >
      <Animated.View style={waddleStyle}>
        <DuckSprite frames={TILE_FRAMES} frame={frame} size={150} />
      </Animated.View>
      <AppText bold color={colors.accent} style={[styles.label, { bottom: 32 + insets.bottom }]}>
        Tuptanie
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', fontSize: 13, letterSpacing: 1.2 },
});
