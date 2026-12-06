/** Przyciski z projektu: `.btn` (akcent), `.btn.secondary` (obrys), `.btn.muted` (szary). */
import type { ComponentType } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

type IconType = ComponentType<{ size?: number; color?: string }>;

type Props = {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'muted';
  icon?: IconType;
  disabled?: boolean;
  loading?: boolean;
  /** Większy przycisk jak „Zrób zdjęcie” na Home. */
  large?: boolean;
  /** Mniejsza etykieta 11 px jak `.device-votes .btn` i `.catalog-actions .btn`. */
  small?: boolean;
  /** Etykieta jest nazwą z bazy i nie jest tłumaczona. */
  raw?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon: Icon,
  disabled,
  loading,
  large,
  small,
  raw,
  style,
  accessibilityLabel,
}: Props) {
  const { colors } = useAppTheme();
  const palette = {
    primary: { bg: colors.accent, border: colors.accent, text: colors.onAccent },
    secondary: { bg: 'transparent', border: colors.accent, text: colors.accent },
    muted: { bg: colors.panel2, border: colors.line, text: colors.text },
  }[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        large && styles.large,
        { backgroundColor: palette.bg, borderColor: palette.border },
        pressed && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={palette.text} />
        ) : Icon ? (
          <Icon size={large ? 19 : small ? 14 : 16} color={palette.text} />
        ) : null}
        <AppText
          bold
          raw={raw}
          color={palette.text}
          style={[styles.label, large && styles.largeLabel, small && styles.smallLabel]}
          numberOfLines={2}
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  large: { minHeight: 52, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  label: { fontSize: 13, textAlign: 'center' },
  largeLabel: { letterSpacing: 0.9 },
  smallLabel: { fontSize: 11, lineHeight: 16 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.55 },
});
