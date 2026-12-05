/** Jutowy worek na elektrośmieci (SVG z wersji webowej) i jego wnętrze jako tło podsumowania. */
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, Line, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

export function SackGraphic({ size, accent }: { size: number; accent: string }) {
  return (
    <Svg width={size} height={size * 1.05} viewBox="0 0 200 210">
      <Path
        d="M55,58 C24,84 16,144 36,178 C54,204 146,204 164,178 C184,144 176,84 145,58 Z"
        fill="#2a1d13"
        stroke={accent}
        strokeWidth={3}
      />
      <Path d="M44,115 Q100,130 156,115" fill="none" stroke="#7a4526" strokeWidth={2} strokeDasharray="6 5" />
      <Rect x={52} y={48} width={96} height={14} fill="#7a4526" stroke={accent} strokeWidth={2} />
      <Path d="M48,48 Q65,18 100,22 Q135,18 152,48 Z" fill="#3a2719" stroke={accent} strokeWidth={2} />
      <Ellipse cx={100} cy={40} rx={38} ry={14} fill="#13151c" stroke={accent} strokeWidth={2} />
    </Svg>
  );
}

/** Ciemna tkanina jutowa z winietą (`#sc-interior`). */
export function SackInterior({ lineColor }: { lineColor: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.bg]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="weaveA" width={10} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={10} stroke={lineColor} strokeOpacity={0.16} strokeWidth={1} />
          </Pattern>
          <Pattern id="weaveB" width={10} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <Line x1={0} y1={0} x2={0} y2={10} stroke="#000000" strokeOpacity={0.34} strokeWidth={1} />
          </Pattern>
          <RadialGradient id="vignette" cx="50%" cy="50%" r="75%">
            <Stop offset="0.45" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.6} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#weaveA)" />
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#weaveB)" />
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#vignette)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: '#16120e' },
});
