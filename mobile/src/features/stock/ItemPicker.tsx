/**
 * Prosty wybierak przedmiotu z katalogu (komponent albo urządzenie) z wyszukiwaniem.
 * Bez wpisanego tekstu pokazuje podpowiedzi (np. komponenty urządzenia) albo początek katalogu.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Field } from '@/ui/Field';

import { useCatalogSearch } from './api';
import { Loading } from './StateViews';
import type { ItemKind, PickedItem } from './types';

const DEBOUNCE_MS = 300;

type Props = {
  kind: ItemKind;
  selected: PickedItem | null;
  onPick: (item: PickedItem) => void;
  /** Lista pokazywana przy pustym wyszukiwaniu zamiast początku katalogu. */
  suggestions?: PickedItem[];
  label?: string;
};

export function ItemPicker({ kind, selected, onPick, suggestions, label }: Props) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const useSuggestions = !query && !!suggestions?.length;
  const search = useCatalogSearch(kind, query, !useSuggestions);
  const items = (useSuggestions ? suggestions : search.data?.items) ?? [];

  return (
    <View>
      <Field
        label={label ?? (kind === 'component' ? 'Szukaj komponentu' : 'Szukaj urządzenia')}
        value={text}
        onChangeText={setText}
        placeholder={kind === 'component' ? 'Oznaczenie lub nazwa' : 'Producent, model, EAN'}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {!useSuggestions && search.isLoading ? <Loading /> : null}
      {!useSuggestions && search.isError ? (
        <AppText variant="meta" color={colors.red}>
          Nie udało się wyszukać.
        </AppText>
      ) : null}
      {!useSuggestions && search.data && items.length === 0 ? <AppText variant="p">Brak wyników.</AppText> : null}
      <View style={styles.list}>
        {items.map((item) => {
          const active = selected?.kind === item.kind && selected.id === item.id;
          return (
            <Pressable
              key={`${item.kind}-${item.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onPick(item)}
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: colors.line },
                active && { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 8 },
                pressed && { backgroundColor: colors.panel2 },
              ]}
            >
              <AppText raw bold color={active ? colors.accent : colors.text} style={styles.title} numberOfLines={2}>
                {item.title}
              </AppText>
              {item.meta ? (
                <AppText raw variant="meta" numberOfLines={1}>
                  {item.meta}
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {!useSuggestions && search.data && search.data.total > items.length ? (
        <AppText variant="meta">{`Pokazano ${items.length} z ${search.data.total}. Zawęź wyszukiwanie.`}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 6 },
  row: { paddingVertical: 10, borderBottomWidth: 1 },
  title: { fontSize: 11 },
});
