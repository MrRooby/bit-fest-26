/**
 * Wybór przedmiotu ogłoszenia z katalogu: komponent albo urządzenie,
 * wyszukiwanie po `/api/components` i `/api/devices` (`q`).
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Chips } from '@/ui/Chip';
import { Field } from '@/ui/Field';

import { useCatalogSearch } from '../api';
import type { CatalogKind } from '../types';

export type PickedItem = { kind: CatalogKind; id: number; name: string };

const KIND_OPTIONS = [
  { value: 'component', label: 'Komponent' },
  { value: 'device', label: 'Urządzenie' },
] as const;

const KIND_LABELS: Record<CatalogKind, string> = { component: 'komponent', device: 'urządzenie' };

type Props = { value: PickedItem | null; onChange: (item: PickedItem | null) => void };

export function ItemPicker({ value, onChange }: Props) {
  const { colors } = useAppTheme();
  const [kind, setKind] = useState<CatalogKind>(value?.kind ?? 'component');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const results = useCatalogSearch(kind, query);

  if (value && !searching) {
    return (
      <View>
        <AppText variant="label">Przedmiot z katalogu</AppText>
        <View style={[styles.picked, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          <AppText raw bold>
            {value.name}
          </AppText>
          <AppText variant="meta">{KIND_LABELS[value.kind]}</AppText>
          <View style={styles.actions}>
            <Button label="Zmień" variant="secondary" onPress={() => setSearching(true)} style={styles.flex} />
            <Button label="Usuń" variant="muted" onPress={() => onChange(null)} style={styles.flex} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View>
      <AppText variant="label">Przedmiot z katalogu (opcjonalnie)</AppText>
      <Chips options={KIND_OPTIONS} value={kind} onChange={setKind} />
      <Field
        value={text}
        onChangeText={setText}
        placeholder={kind === 'component' ? 'Oznaczenie lub nazwa…' : 'Producent lub model…'}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {query.trim() ? (
        <View style={[styles.results, { borderColor: colors.line }]}>
          {results.isPending ? (
            <ActivityIndicator color={colors.accent} style={styles.loading} />
          ) : results.isError ? (
            <AppText variant="meta" style={styles.row}>
              Nie udało się wyszukać.
            </AppText>
          ) : results.data?.length ? (
            results.data.map((hit, index) => (
              <Pressable
                key={`${hit.kind}-${hit.id}`}
                accessibilityRole="button"
                onPress={() => {
                  onChange({ kind: hit.kind, id: hit.id, name: hit.name });
                  setSearching(false);
                  setText('');
                }}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: pressed ? colors.panel2 : colors.panel },
                  index < (results.data?.length ?? 0) - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                ]}
              >
                <AppText raw style={styles.hitName}>
                  {hit.name}
                </AppText>
                {hit.meta ? (
                  <AppText raw variant="meta">
                    {hit.meta}
                  </AppText>
                ) : null}
              </Pressable>
            ))
          ) : (
            <AppText variant="meta" style={styles.row}>
              Brak wyników.
            </AppText>
          )}
        </View>
      ) : null}
      {value ? <Button label="Anuluj" variant="muted" onPress={() => setSearching(false)} style={styles.cancel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picked: { borderWidth: 1, padding: 12 },
  actions: { flexDirection: 'row', gap: 7, marginTop: 10 },
  flex: { flex: 1 },
  results: { borderWidth: 1, marginTop: 6 },
  row: { padding: 11 },
  hitName: { fontSize: 11 },
  loading: { padding: 12 },
  cancel: { marginTop: 8 },
});
