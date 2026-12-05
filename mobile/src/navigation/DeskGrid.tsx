/** Tło kokpitu: ukośna krata (dwa wzory linii co 10 px, jak `body.mode-desktop` w frontend/). */
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';

import { useAppTheme } from '@/theme/useAppTheme';

export function DeskGrid() {
  const { colors, isLight } = useAppTheme();
  // Na jasnych paletach słabsze linie, żeby krata nie dominowała.
  const lineOpacity = isLight ? 0.22 : 0.35;
  const shadeOpacity = isLight ? 0.05 : 0.34;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="deskGridA" width={10} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={10} stroke={colors.line} strokeOpacity={lineOpacity} strokeWidth={1} />
          </Pattern>
          <Pattern id="deskGridB" width={10} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <Line x1={0} y1={0} x2={0} y2={10} stroke="#000000" strokeOpacity={shadeOpacity} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#deskGridA)" />
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#deskGridB)" />
      </Svg>
    </View>
  );
}
