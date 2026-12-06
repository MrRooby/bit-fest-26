/** Dymek `.chat-bubble` z projektu; mój po prawej, w kolorze highlight z ramką akcentu. */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import type { Message } from './api';
import { formatWhen } from './logic';

type Props = { message: Message; mine: boolean };

export const ChatBubble = memo(function ChatBubble({ message, mine }: Props) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', borderColor: colors.accent, backgroundColor: colors.highlight }
          : { alignSelf: 'flex-start', borderColor: colors.line, backgroundColor: colors.panel },
      ]}
    >
      <AppText bold raw color={colors.accent} style={styles.head}>
        {`${message.sender} · ${formatWhen(message.created_at)}`}
      </AppText>
      <AppText raw selectable style={styles.body}>
        {message.body}
      </AppText>
    </View>
  );
});

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', marginVertical: 9, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
  head: { fontSize: 10, marginBottom: 5 },
  body: { fontSize: 12, lineHeight: 18 },
});
