/** Rozwijana lista z projektu (`.category-picker`): etykieta, pole z wartością i lista opcji pod spodem. */
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

export type DropdownOption<T extends string> = { value: T; label: string; raw?: boolean };

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  /** Tekst zamiast listy, gdy opcje się wczytują. */
  placeholder?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Dropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
  compact,
  style,
}: Props<T>) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const Icon = open ? ChevronUp : ChevronDown;

  return (
    <View style={[styles.picker, compact && styles.compact, style]}>
      <AppText variant="label" style={styles.label}>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={[
          styles.trigger,
          { backgroundColor: colors.inputBg, borderColor: open ? colors.accent : colors.line },
        ]}
      >
        <AppText raw={selected?.raw} numberOfLines={1} style={styles.value}>
          {selected?.label ?? placeholder ?? ''}
        </AppText>
        <Icon size={16} color={colors.accent} />
      </Pressable>
      {open ? (
        <ScrollView
          nestedScrollEnabled
          style={[styles.options, { backgroundColor: colors.panel, borderColor: colors.accent }]}
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.option,
                  { borderBottomColor: colors.line, backgroundColor: active || pressed ? colors.panel2 : colors.panel },
                ]}
              >
                <AppText raw={option.raw} color={active ? colors.accent : colors.text} style={styles.optionText}>
                  {option.label}
                </AppText>
              </Pressable>
            );
          })}
          {options.length === 0 && placeholder ? (
            <View style={styles.option}>
              <AppText variant="small">{placeholder}</AppText>
            </View>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { marginVertical: 12 },
  compact: { marginVertical: 4 },
  label: { marginTop: 0 },
  trigger: {
    minHeight: 43,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  value: { flex: 1 },
  options: { maxHeight: 220, borderWidth: 1, borderTopWidth: 0 },
  option: { padding: 11, borderBottomWidth: 1 },
  optionText: { fontSize: 11 },
});
