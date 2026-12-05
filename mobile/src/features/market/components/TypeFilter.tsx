/**
 * Filtr typu ogłoszeń z projektu (`.market-filter`): chip z bieżącym typem (dotknięcie wraca
 * do „wszystkie”) i przycisk „•••” z menu typów (`.market-options`).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Chip } from '@/ui/Chip';

import { FILTER_TYPES, LISTING_TYPE_LABELS, type TypeFilter as TypeFilterValue } from '../logic';

type Props = {
  value: TypeFilterValue;
  onChange: (value: TypeFilterValue) => void;
  includeClosed: boolean;
  onToggleClosed: () => void;
};

export function TypeFilter({ value, onChange, includeClosed, onToggleClosed }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Chip
          label={value === 'all' ? 'wszystkie' : LISTING_TYPE_LABELS[value]}
          active
          onPress={() => {
            onChange('all');
            setOpen(false);
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Więcej typów ogłoszeń')}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((o) => !o)}
          style={({ pressed }) => [
            styles.more,
            { backgroundColor: colors.panel, borderColor: open ? colors.accent : colors.line },
            pressed && { opacity: 0.8 },
          ]}
        >
          <AppText raw bold color={colors.text} style={styles.dots}>
            •••
          </AppText>
        </Pressable>
        <Chip label="z zamkniętymi" active={includeClosed} onPress={onToggleClosed} />
      </View>
      {open ? (
        <View style={[styles.options, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          {FILTER_TYPES.map((type, index) => (
            <Pressable
              key={type}
              accessibilityRole="button"
              accessibilityState={{ selected: value === type }}
              onPress={() => {
                onChange(type);
                setOpen(false);
              }}
              style={({ pressed }) => [
                styles.option,
                index < FILTER_TYPES.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                pressed && { backgroundColor: colors.panel2 },
              ]}
            >
              <AppText style={styles.optionText} color={value === type ? colors.accent : colors.text}>
                {LISTING_TYPE_LABELS[type]}
              </AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  more: { borderWidth: 1, paddingVertical: 8, paddingHorizontal: 12, justifyContent: 'center' },
  dots: { fontSize: 10, letterSpacing: 1 },
  options: {
    alignSelf: 'flex-start',
    minWidth: 130,
    borderWidth: 1,
    marginTop: 4,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
  },
  option: { padding: 10 },
  optionText: { fontSize: 10 },
});
