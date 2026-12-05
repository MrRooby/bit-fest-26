/**
 * Kaczka ze sprite'ów: wszystkie klatki leżą na sobie, widoczna jest ta o indeksie `frame`.
 * Dzięki temu zmiana klatki nie przeładowuje obrazka i dzieje się na wątku UI.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import type { DuckPose } from './frames';
import { DUCK_SPRITES } from './sprites';

type Props = {
  frames: readonly DuckPose[];
  frame: SharedValue<number>;
  size: number;
  style?: StyleProp<ViewStyle>;
};

function Layer({ pose, index, frame }: { pose: DuckPose; index: number; frame: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: Math.round(frame.get()) === index ? 1 : 0 }));
  return (
    <Animated.Image
      source={DUCK_SPRITES[pose]}
      resizeMode="contain"
      accessible={false}
      accessibilityIgnoresInvertColors
      style={[StyleSheet.absoluteFill, style]}
    />
  );
}

export function DuckSprite({ frames, frame, size, style }: Props) {
  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      {frames.map((pose, index) => (
        <Layer key={pose} pose={pose} index={index} frame={frame} />
      ))}
    </View>
  );
}
