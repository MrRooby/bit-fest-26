/**
 * Wybór komponentów z katalogu z ilością (sekcja „Co jest w środku” urządzenia
 * i „Potrzebne komponenty” instrukcji) oraz lista wybranych.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';

import { useComponentSearch } from '../api';
import { parseQuantity, type PickedComponent } from '../logic';
import { useDebounced } from '../useDebounced';

type Props = {
  value: readonly PickedComponent[];
  onAdd: (item: PickedComponent) => void;
  onRemove: (componentId: number) => void;
};

export function ComponentPicker({ value, onAdd, onRemove }: Props) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Omit<PickedComponent, 'quantity'> | null>(null);
  const [qty, setQty] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(query);
  const results = useComponentSearch(selected ? '' : debounced);

  function add() {
    const quantity = parseQuantity(qty);
    if (!selected) return setError('Wybierz komponent z listy.');
    if (quantity === null) return setError('Ilość musi być liczbą całkowitą od 1.');
    onAdd({ ...selected, quantity });
    setSelected(null);
    setQuery('');
    setQty('1');
    setError(null);
  }

  return (
    <View>
      {value.length === 0 ? <AppText variant="p">Lista komponentów jest pusta.</AppText> : null}
      {value.map((c) => (
        <View key={c.component_id} style={[styles.line, { borderBottomColor: colors.line }]}>
          <AppText raw style={styles.flex}>{`${c.name} (${c.part_number}) · ${c.quantity} szt.`}</AppText>
          <Pressable accessibilityRole="button" onPress={() => onRemove(c.component_id)} hitSlop={6}>
            <AppText bold color={colors.red} style={styles.small}>
              Usuń
            </AppText>
          </Pressable>
        </View>
      ))}

      <Field
        label="Komponent z katalogu"
        value={selected ? `${selected.name} (${selected.part_number})` : query}
        onChangeText={(text) => {
          setSelected(null);
          setQuery(text);
        }}
        placeholder="Oznaczenie lub nazwa"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {!selected && results.data?.items.length ? (
        <View style={[styles.results, { borderColor: colors.line, backgroundColor: colors.panel }]}>
          {results.data.items.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => {
                setSelected({ component_id: c.id, part_number: c.part_number, name: c.name });
                setError(null);
              }}
              style={({ pressed }) => [
                styles.result,
                { borderBottomColor: colors.line },
                pressed && { backgroundColor: colors.panel2 },
              ]}
            >
              <AppText raw style={styles.small}>{`${c.part_number} · ${c.name}`}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!selected && debounced.trim().length >= 2 && results.data?.items.length === 0 ? (
        <AppText variant="small" style={styles.hint}>
          Brak pasujących komponentów. Najpierw dodaj komponent do katalogu.
        </AppText>
      ) : null}
      <Field label="Ilość" value={qty} onChangeText={setQty} keyboardType="number-pad" error={error} />
      <Button label="Dodaj komponent" variant="secondary" onPress={add} style={styles.add} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  flex: { flex: 1, fontSize: 11 },
  small: { fontSize: 11 },
  results: { borderWidth: 1, borderTopWidth: 0 },
  result: { padding: 10, borderBottomWidth: 1 },
  hint: { marginTop: 5 },
  add: { marginTop: 10 },
});
