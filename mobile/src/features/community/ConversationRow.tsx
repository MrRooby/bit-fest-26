/** Rozmowa na liście (`.chat-row` w karcie): awatar, nick, ogłoszenie, ostatnia wiadomość, nieprzeczytane. */
import { ChevronRight } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Tag } from '@/ui/Tag';

import type { Conversation } from './api';
import { ChatAvatar } from './ChatAvatar';
import { formatWhen, isMine, previewText } from './logic';

type Props = { conversation: Conversation; me: string | null; onPress: () => void };

export function ConversationRow({ conversation, me, onPress }: Props) {
  const { colors } = useAppTheme();
  const { with_username: peer, last_message: last, unread } = conversation;
  return (
    <Card onPress={onPress} highlighted={unread > 0} accessibilityLabel={`${peer}, ${conversation.listing_title}`}>
      <View style={styles.row}>
        <ChatAvatar username={peer} />
        <View style={styles.text}>
          <View style={styles.top}>
            <AppText variant="title" raw numberOfLines={1} style={styles.flex}>
              {peer}
            </AppText>
            <AppText variant="small" raw>
              {formatWhen(last.created_at)}
            </AppText>
          </View>
          <AppText variant="meta" raw numberOfLines={1} color={colors.accent}>
            {conversation.listing_title}
          </AppText>
          <AppText variant="meta" numberOfLines={1}>
            {isMine(last, me) ? 'Ty: ' : null}
            <AppText variant="meta" raw>
              {previewText(last)}
            </AppText>
          </AppText>
          {conversation.listing_is_active ? null : <Tag label="Zamknięte" />}
        </View>
        {unread > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.accent }]}>
            <AppText bold raw color={colors.onAccent} style={styles.badgeText}>
              {unread > 99 ? '99+' : String(unread)}
            </AppText>
          </View>
        ) : null}
        <ChevronRight size={20} color={colors.text} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10 },
});
