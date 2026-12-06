/** Przełącznik widoczności pozycji z projektu (`.toggle`): pole wyboru i „Publiczna” / „Prywatna”. */
import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

type Props = {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

export function PublicToggle({ value, onChange, disabled }: Props) {
  const { colors, isLight } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={t('Publiczna')}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dim]}
    >
      <View
        style={[
          styles.box,
          value
            ? { backgroundColor: colors.accent, borderColor: colors.accent }
            // Jak domyślne pole wyboru przeglądarki w projekcie: jasne, puste.
            : { backgroundColor: isLight ? colors.panel : colors.text, borderColor: colors.muted },
        ]}
      >
        {value ? <Check size={11} color={colors.onAccent} strokeWidth={3.5} /> : null}
      </View>
      <AppText color={colors.muted} style={styles.label}>
        {value ? 'Publiczna' : 'Prywatna'}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 2 },
  box: { width: 14, height: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11 },
  dim: { opacity: 0.7 },
});
