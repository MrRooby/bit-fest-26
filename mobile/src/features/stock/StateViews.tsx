/** Stany ekranów zapasu: ładowanie, błąd z ponowieniem, pusta lista, „Pokaż więcej”. */
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';

export function Loading() {
  const { colors } = useAppTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Card notice>
      <AppText bold>Nie udało się wczytać danych</AppText>
      <AppText variant="p" raw>
        {describeError(error)}
      </AppText>
      <Button label="Spróbuj ponownie" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

export function EmptyNotice({ text }: { text: string }) {
  return (
    <Card notice>
      <AppText variant="p" style={styles.flat}>
        {text}
      </AppText>
    </Card>
  );
}

export function MoreButton({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  return <Button label="Pokaż więcej" variant="muted" loading={loading} onPress={onPress} style={styles.more} />;
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 28, alignItems: 'center' },
  flat: { marginVertical: 0 },
  more: { marginTop: 4 },
});
