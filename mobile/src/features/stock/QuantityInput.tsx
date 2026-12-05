/** Pole ilości z przyciskami − i + (liczba całkowita od 1). */
import { Minus, Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Field } from '@/ui/Field';

import { parseQuantity, stepQuantity } from './logic';

type Props = {
  value: string;
  onChange: (text: string) => void;
  label?: string;
};

export function QuantityInput({ value, onChange, label = 'Ilość' }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const parsed = parseQuantity(value);

  function step(delta: number) {
    onChange(String(stepQuantity(parsed ?? 1, parsed === null ? 0 : delta)));
  }

  const buttonStyle = [styles.button, { backgroundColor: colors.panel, borderColor: colors.line }];
  return (
    <View>
      <AppText variant="label">{label}</AppText>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mniej')}
          onPress={() => step(-1)}
          disabled={parsed !== null && parsed <= 1}
          style={({ pressed }) => [buttonStyle, pressed && { borderColor: colors.accent }, parsed !== null && parsed <= 1 && styles.disabled]}
        >
          <Minus size={16} color={colors.accent} />
        </Pressable>
        <View style={styles.input}>
          <Field
            value={value}
            onChangeText={(text) => onChange(text.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            maxLength={6}
            accessibilityLabel={t(label)}
            error={value !== '' && parsed === null ? t('Podaj liczbę od 1.') : null}
            style={styles.center}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Więcej')}
          onPress={() => step(1)}
          style={({ pressed }) => [buttonStyle, pressed && { borderColor: colors.accent }]}
        >
          <Plus size={16} color={colors.accent} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  button: { width: 43, height: 43, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1 },
  center: { textAlign: 'center' },
  disabled: { opacity: 0.55 },
});
