/**
 * Filtr typu ogłoszeń z projektu (`.market-filter`): poziomy pasek chipów („wszystkie”,
 * typy ogłoszeń i przełącznik „z zamkniętymi”).
 */
import { ScrollView, StyleSheet } from 'react-native';

import { Chip } from '@/ui/Chip';

import { FILTER_TYPES, LISTING_TYPE_LABELS, type TypeFilter as TypeFilterValue } from '../logic';

type Props = {
  value: TypeFilterValue;
  onChange: (value: TypeFilterValue) => void;
  includeClosed: boolean;
  onToggleClosed: () => void;
};

export function TypeFilter({ value, onChange, includeClosed, onToggleClosed }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      <Chip label="wszystkie" active={value === 'all'} onPress={() => onChange('all')} />
      {FILTER_TYPES.map((type) => (
        <Chip
          key={type}
          label={LISTING_TYPE_LABELS[type]}
          active={value === type}
          onPress={() => onChange(type)}
        />
      ))}
      <Chip label="z zamkniętymi" active={includeClosed} onPress={onToggleClosed} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, marginVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
