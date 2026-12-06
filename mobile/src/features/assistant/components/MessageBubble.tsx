/**
 * Dymek czatu z kaczką (`.chat-bubble` z projektu): mój po prawej, kaczki po lewej.
 * Przy odpowiedzi: ostrzeżenia bezpieczeństwa nad treścią.
 */
import { TriangleAlert } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import type { ChatMessage } from '../types';
import { ChatMarkdown } from './ChatMarkdown';

type Props = { message: ChatMessage; me: string; animate: boolean };

export const MessageBubble = memo(function MessageBubble({ message, me, animate }: Props) {
  const { colors } = useAppTheme();
  const mine = message.role === 'user';
  const warnings = message.warnings ?? [];

  return (
    <Animated.View
      entering={animate ? FadeInDown.duration(260) : undefined}
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', borderColor: message.failed ? colors.red : colors.accent, backgroundColor: colors.highlight }
          : { alignSelf: 'flex-start', borderColor: colors.line, backgroundColor: colors.panel },
      ]}
    >
      {mine ? (
        <AppText bold raw color={colors.accent} style={styles.head}>
          {me}
        </AppText>
      ) : (
        <AppText bold color={colors.accent} style={styles.head}>
          AI Kaczka
        </AppText>
      )}

      {warnings.map((warning, i) => (
        <View key={i} style={[styles.warning, { borderColor: colors.red }]} accessibilityRole="alert">
          <TriangleAlert size={14} color={colors.red} />
          <AppText raw color={colors.red} style={styles.warningText}>
            {warning}
          </AppText>
        </View>
      ))}

      {message.welcome ? (
        <AppText style={styles.body}>{message.text}</AppText>
      ) : mine ? (
        <AppText raw selectable style={styles.body}>
          {message.text}
        </AppText>
      ) : (
        <ChatMarkdown source={message.text} />
      )}

      {message.failed ? (
        <AppText variant="small" color={colors.red} style={styles.failed}>
          Bez odpowiedzi
        </AppText>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', marginVertical: 9, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
  head: { fontSize: 10, marginBottom: 5 },
  body: { fontSize: 12, lineHeight: 18 },
  warning: { flexDirection: 'row', gap: 6, borderWidth: 1, padding: 7, marginBottom: 8, alignItems: 'flex-start' },
  warningText: { flex: 1, fontSize: 11, lineHeight: 16 },
  failed: { marginTop: 6 },
});
