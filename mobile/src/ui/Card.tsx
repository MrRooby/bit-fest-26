/** Karty z projektu: `.card`, `.card-button` (klikalna) i `.notice` (z paskiem akcentu). */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { toneColor, type Tone } from '@/theme/tones';
import { useAppTheme } from '@/theme/useAppTheme';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  notice?: boolean;
  /** Obramowanie w kolorze akcentu (np. wyróżniona rozmowa). */
  highlighted?: boolean;
  /** Obramowanie w kolorze z palety według przeznaczenia karty (np. typ ogłoszenia). */
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, notice, highlighted, tone, style, accessibilityLabel }: Props) {
  const { colors } = useAppTheme();
  const border = highlighted ? colors.accent : tone ? toneColor(colors, tone) : colors.line;
  const base = [
    styles.card,
    { backgroundColor: colors.panel, borderColor: border },
    notice && { borderLeftWidth: 3, borderLeftColor: colors.accent },
  ];
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { borderColor: tone ? colors.text : colors.accent }, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 10, marginVertical: 6 },
});
