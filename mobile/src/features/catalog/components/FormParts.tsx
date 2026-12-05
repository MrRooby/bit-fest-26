/** Wspólne elementy formularzy katalogu: podobne wpisy, przycisk zapisu z błędem. */
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ItemCard } from '@/ui/ItemCard';

import { useComponentSearch, useDeviceSearch } from '../api';
import { deviceTitle } from '../logic';
import { useDebounced } from '../useDebounced';

const SIMILAR_HINT = 'Wpisz oznaczenie, nazwę lub model, aby sprawdzić podobne pozycje.';

/** „Podobne istniejące wpisy” (GUI.md ekran 6): ostrzeżenie przed duplikatem. */
export function SimilarEntries({ type, query, excludeId }: { type: 'component' | 'device'; query: string; excludeId: number | null }) {
  const router = useRouter();
  const debounced = useDebounced(query.trim());
  const components = useComponentSearch(type === 'component' ? debounced : '');
  const devices = useDeviceSearch(type === 'device' ? debounced : '');
  const items =
    type === 'component'
      ? (components.data?.items ?? []).map((c) => ({ id: c.id, title: c.name, meta: `${c.part_number} · ${c.manufacturer ?? '—'}` }))
      : (devices.data?.items ?? []).map((d) => ({ id: d.id, title: deviceTitle(d), meta: d.category }));
  const similar = items.filter((i) => i.id !== excludeId);
  const searched = debounced.length >= 2 && (type === 'component' ? components.isSuccess : devices.isSuccess);

  if (!searched || similar.length === 0) {
    return (
      <Card>
        <AppText variant="p">{searched ? 'Brak podobnych wpisów.' : SIMILAR_HINT}</AppText>
      </Card>
    );
  }
  return (
    <View>
      {similar.map((i) => (
        <ItemCard key={i.id} noImage title={i.title} meta={i.meta} onPress={() => router.push(`/${type}/${i.id}`)} />
      ))}
    </View>
  );
}

export function SubmitBar({
  label,
  onPress,
  loading,
  error,
}: {
  label: string;
  onPress: () => void;
  loading: boolean;
  /** Komunikat nad przyciskiem (walidacja albo błąd serwera). */
  error: string | null;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.bar}>
      {error ? (
        <AppText raw color={colors.red} style={styles.error}>
          {error}
        </AppText>
      ) : null}
      <Button label={label} onPress={onPress} loading={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { marginVertical: 13 },
  error: { marginBottom: 8 },
});
