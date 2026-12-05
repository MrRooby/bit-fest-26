/**
 * Pole wyboru z projektu (`select` i `.category-picker`): etykieta, pole z wybraną wartością
 * i rozwijana lista opcji. Lista jest w układzie (nie nad treścią), bo na Androidzie
 * dotyk poza granicami rodzica nie działa.
 */
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

type Props<T extends string> = {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function Select<T extends string>({ label, options, value, onChange }: Props<T>) {
  const { colors } = useAppTheme();
  const t = useT();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  const Icon = open ? ChevronUp : ChevronDown;

  return (
    <View>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? t(label) : undefined}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={[
          styles.trigger,
          { backgroundColor: colors.inputBg, borderColor: open ? colors.accent : colors.line },
        ]}
      >
        <AppText style={styles.value}>{current?.label ?? ''}</AppText>
        <Icon size={16} color={colors.accent} />
      </Pressable>
      {open ? (
        <View style={[styles.options, { backgroundColor: colors.panel, borderColor: colors.accent }]}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.option,
                  index < options.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                  (selected || pressed) && { backgroundColor: colors.panel2 },
                ]}
              >
                <AppText style={styles.optionText} color={selected ? colors.accent : colors.text}>
                  {option.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: 43,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  value: { fontSize: 12, flex: 1 },
  options: { borderWidth: 1, marginTop: -1 },
  option: { padding: 11 },
  optionText: { fontSize: 11 },
});
