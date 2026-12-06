/** Wspólne stany ekranów katalogu: ładowanie, błąd z ponowieniem, „Pokaż więcej”, offline. */
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

export function Loading() {
  const { colors } = useAppTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

export function ErrorCard({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Card notice>
      <AppText color={colors.red}>{describeError(error)}</AppText>
      {onRetry ? <Button label="Spróbuj ponownie" variant="secondary" onPress={onRetry} style={styles.retry} /> : null}
    </Card>
  );
}

export function LoadMore({ onPress, loading }: { onPress: () => void; loading: boolean }) {
  return <Button label="Pokaż więcej" variant="muted" onPress={onPress} loading={loading} style={styles.more} />;
}

/** Ekran wymagający serwera w trybie offline. */
export function OfflineScreen({ title }: { title: string }) {
  return (
    <Screen>
      <Heading title={title} />
      <OfflineNotice />
    </Screen>
  );
}

/** Zły identyfikator w adresie. */
export function NotFoundScreen() {
  return (
    <Screen>
      <Card notice>
        <AppText>Nie znaleziono.</AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 24, alignItems: 'center' },
  retry: { marginTop: 10 },
  more: { marginTop: 6 },
});
