/** Kwadratowy przycisk z ikoną z górnego paska projektu (`.iconbtn`). */
import type { ComponentType } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';

type Props = {
  icon: ComponentType<{ size?: number; color?: string }>;
  label: string;
  onPress: () => void;
};

export function IconButton({ icon: Icon, label, onPress }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(label)}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.panel, borderColor: pressed ? colors.accent : colors.line },
      ]}
    >
      <Icon size={16} color={colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 32, height: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
