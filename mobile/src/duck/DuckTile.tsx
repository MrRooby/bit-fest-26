/**
 * Kafelek „AI Kaczka” z Home (`.duck-tile` z projektu). Zamiast emoji animowana kaczka:
 * spokojny oddech, co kilka sekund kłapnięcie dziobem albo krok w miejscu.
 * Animacja działa tylko, gdy Home jest widoczny i system nie ogranicza ruchu.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { useBreathStyle, useFrameLoop, useMotionAllowed } from './animation';
import { DuckSprite } from './DuckSprite';
import { poseIndex, TILE_FRAMES, tileLoopSteps } from './frames';

type Props = { onPress: () => void };

const IDLE = poseIndex(TILE_FRAMES, 'idle_closed');

export function DuckTile({ onPress }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const active = useMotionAllowed();
  const frame = useSharedValue(IDLE);
  const steps = useMemo(() => tileLoopSteps(), []);
  useFrameLoop(frame, steps, active, IDLE);
  const breath = useBreathStyle(active);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Naczelny Złomiarz')}
      onPress={onPress}
      style={({ pressed }) => [styles.pressable, pressed && { opacity: 0.9 }]}
    >
      <LinearGradient
        colors={colors.duckTile}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.tile, { borderColor: colors.accent }]}
      >
        <Animated.View style={breath}>
          <DuckSprite frames={TILE_FRAMES} frame={frame} size={150} />
        </Animated.View>
        <AppText bold color={colors.accent} style={styles.title}>
          Naczelny Złomiarz
        </AppText>
        <AppText color={colors.muted} style={styles.subtitle}>
          KWA! POROZMAWIAJMY O ELEKTRONICE
        </AppText>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { width: '100%' },
  tile: {
    minHeight: 260,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  title: { fontSize: 19 },
  subtitle: { fontSize: 11, textAlign: 'center' },
});
