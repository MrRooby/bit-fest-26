/** Stany zapytania na ekranach Marketu: ładowanie i błąd z ponowieniem. */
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

export function ErrorCard({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card notice>
      <AppText bold>Nie udało się wczytać danych.</AppText>
      <AppText variant="p">{describeError(error)}</AppText>
      {onRetry ? <Button label="Spróbuj ponownie" variant="secondary" onPress={onRetry} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 24, alignItems: 'center' },
});
