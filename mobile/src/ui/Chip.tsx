/** Przełączniki `.chip` z projektu (np. Komponenty / Urządzenia / Instrukcje). */
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { Dropdown } from '@/features/catalog/components/Dropdown';
import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

type ChipProps = {
  label: string;
  active?: boolean;
  onPress?: () => void;
  raw?: boolean;
};

export function Chip({ label, active, onPress, raw }: ChipProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: colors.panel, borderColor: active ? colors.accent : colors.line },
        pressed && { opacity: 0.8 },
      ]}
    >
      <AppText raw={raw} style={styles.label} color={active ? colors.accent : colors.muted}>
        {label}
      </AppText>
    </Pressable>
  );
}

type ChipsProps<T extends string> = {
  options: readonly { value: T; label: string; raw?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
};

/** Poziomy rząd chipów z jednym wybranym (dla >3 opcji zwijany Dropdown). */
export function Chips<T extends string>({ options, value, onChange, label }: ChipsProps<T>) {
  if (options.length > 3) {
    return <Dropdown compact label={label ?? 'Wybierz'} value={value} options={options} onChange={onChange} />;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroll}>
      {options.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          raw={option.raw}
          active={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, minHeight: 38, paddingVertical: 9, paddingHorizontal: 12, justifyContent: 'center' },
  label: { fontSize: 12 },
  scroll: { flexGrow: 0, marginVertical: 12 },
  row: { gap: 6 },
});
