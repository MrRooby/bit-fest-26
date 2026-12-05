/** Karty z projektu: `.card`, `.card-button` (klikalna) i `.notice` (z paskiem akcentu). */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  notice?: boolean;
  /** Obramowanie w kolorze akcentu (np. wyróżniona rozmowa). */
  highlighted?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, notice, highlighted, style, accessibilityLabel }: Props) {
  const { colors } = useAppTheme();
  const base = [
    styles.card,
    { backgroundColor: colors.panel, borderColor: highlighted ? colors.accent : colors.line },
    notice && { borderLeftWidth: 3, borderLeftColor: colors.accent },
  ];
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { borderColor: colors.accent }, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 14, marginVertical: 10 },
});
