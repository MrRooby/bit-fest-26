/** Wczytywanie albo błąd zapytania: komunikat z przyciskiem „Spróbuj ponownie”. */
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';

type Props = { loading: boolean; error: unknown; onRetry: () => void };

export function LoadState({ loading, error, onRetry }: Props) {
  const { colors } = useAppTheme();
  if (error) {
    return (
      <Card notice>
        <AppText variant="p" raw>
          {describeError(error)}
        </AppText>
        <Button label="Spróbuj ponownie" variant="secondary" onPress={onRetry} />
      </Card>
    );
  }
  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 24, alignItems: 'center' },
});
