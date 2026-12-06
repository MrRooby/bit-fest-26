/** Kwadratowy awatar `.chat-avatar` z projektu: inicjał nicka w ramce akcentu. */
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { initial } from './logic';

export function ChatAvatar({ username }: { username: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.avatar, { borderColor: colors.accent, backgroundColor: colors.highlight }]}>
      <AppText raw color={colors.accent} style={styles.letter}>
        {initial(username)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 46, height: 46, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 21, lineHeight: 26 },
});
