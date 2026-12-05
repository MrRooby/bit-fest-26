/**
 * Filtr typu ogłoszeń: jedna rozwijana lista typów („wszystkie” / sprzedam / oddam / szukam / wymienię).
 */
import { StyleSheet, View } from 'react-native';

import { FILTER_TYPES, LISTING_TYPE_LABELS, type TypeFilter as TypeFilterValue } from '../logic';
import { Select } from './Select';

const TYPE_OPTIONS: readonly { value: TypeFilterValue; label: string }[] = [
  { value: 'all', label: 'wszystkie' },
  ...FILTER_TYPES.map((type) => ({ value: type, label: LISTING_TYPE_LABELS[type] })),
];

type Props = {
  value: TypeFilterValue;
  onChange: (value: TypeFilterValue) => void;
};

export function TypeFilter({ value, onChange }: Props) {
  return (
    <View style={styles.wrap}>
      <Select<TypeFilterValue> label="Typ ogłoszenia" options={TYPE_OPTIONS} value={value} onChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4 },
});
