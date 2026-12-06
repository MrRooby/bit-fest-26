/** Przełącznik „Lista / Mapa” na ekranie Marketu (`.btn.market-action`, wybrany z akcentem). */
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

export type MarketAction = 'list' | 'map';

const ACTIONS: readonly { value: MarketAction; label: string }[] = [
  { value: 'list', label: 'Lista' },
  { value: 'map', label: 'Mapa' },
];

type Props = {
  selected: MarketAction | null;
  onPress: (action: MarketAction) => void;
};

export function MarketActions({ selected, onPress }: Props) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      {ACTIONS.map(({ value, label }) => {
        const active = selected === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onPress(value)}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: colors.panel2, borderColor: active ? colors.accent : colors.line },
              pressed && { opacity: 0.8 },
            ]}
          >
            <AppText bold color={active ? colors.accent : colors.muted} style={styles.label}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 7, marginVertical: 13 },
  button: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 12, textAlign: 'center' },
});
