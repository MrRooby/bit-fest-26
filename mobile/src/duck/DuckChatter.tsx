/**
 * Kaczka w czacie (`startDuckChatter` z wersji webowej): kłapie dziobem, gdy „mówi” odpowiedź,
 * zbiera myśli (gather) w trakcie czekania na serwer, a w ciszy tylko spokojnie oddycha.
 */
import { useMemo } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';

import { useBreathStyle, useFrameLoop, useMotionAllowed } from './animation';
import { DuckSprite } from './DuckSprite';
import { alternateSteps, chatterSteps, poseIndex, type DuckPose } from './frames';

export type ChatterMode = 'idle' | 'thinking' | 'talking';

const FRAMES: readonly DuckPose[] = ['idle_closed', 'talk_open', 'gather'];
const IDLE = poseIndex(FRAMES, 'idle_closed');
const TALKING = chatterSteps(FRAMES);
const THINKING = alternateSteps(FRAMES, 'gather', 'idle_closed', 420);

type Props = { mode: ChatterMode; size: number; style?: StyleProp<ViewStyle> };

export function DuckChatter({ mode, size, style }: Props) {
  const active = useMotionAllowed();
  const frame = useSharedValue(IDLE);
  const steps = useMemo(() => (mode === 'talking' ? TALKING : mode === 'thinking' ? THINKING : null), [mode]);
  // Przy ograniczonym ruchu poza: myślenie = gather, reszta = zamknięty dziób.
  const rest = mode === 'thinking' ? poseIndex(FRAMES, 'gather') : IDLE;
  useFrameLoop(frame, steps, active, rest);
  const breath = useBreathStyle(active && mode !== 'talking', mode === 'thinking' ? 700 : 1700);

  return (
    <Animated.View style={[breath, style]}>
      <DuckSprite frames={FRAMES} frame={frame} size={size} />
    </Animated.View>
  );
}
