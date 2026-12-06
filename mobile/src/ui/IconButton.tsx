/** Kwadratowy przycisk z ikoną z górnego paska projektu (`.iconbtn`). */
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

type Props = {
  icon: ComponentType<{ size?: number; color?: string }>;
  label: string;
  onPress: () => void;
  /** Opcjonalny znaczek w rogu (np. liczba nowych powiadomień); `null` / brak = bez znaczka. */
  badge?: string | null;
};

export function IconButton({ icon: Icon, label, onPress, badge }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${t(label)} (${badge})` : t(label)}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.panel, borderColor: pressed ? colors.accent : colors.line },
      ]}
    >
      <Icon size={18} color={colors.accent} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.accent, borderColor: colors.bg }]}>
          <Text style={[styles.badgeText, { color: colors.onAccent }]}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 38, height: 38, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 3,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: FONT.bold, fontSize: 10, lineHeight: 12 },
});
