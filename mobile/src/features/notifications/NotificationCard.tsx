/** Karta powiadomienia (`.notification-card` z projektu): ikona wg typu, tytuł, treść, czas. */
import { MessageCircle, Package, Tag as TagIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { formatWhen } from '@/features/community/logic';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';

import type { AppNotification, NotificationType } from './logic';

const ICONS: Record<NotificationType, typeof MessageCircle> = {
  message: MessageCircle,
  price: TagIcon,
  listing: Package,
};

type Props = { notification: AppNotification; isNew: boolean; onPress?: () => void };

export function NotificationCard({ notification, isNew, onPress }: Props) {
  const { colors } = useAppTheme();
  const Icon = ICONS[notification.type];
  return (
    <Card
      onPress={onPress}
      highlighted={isNew}
      accessibilityLabel={`${notification.title}: ${notification.body}`}
    >
      <View style={styles.row}>
        <Icon size={20} color={colors.accent} />
        <View style={styles.text}>
          <View style={styles.top}>
            <AppText variant="title" style={styles.flex}>
              {notification.title}
            </AppText>
            <AppText variant="small" raw>
              {formatWhen(notification.created_at)}
            </AppText>
          </View>
          <AppText variant="p" raw style={styles.body}>
            {notification.body}
          </AppText>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  text: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  flex: { flex: 1 },
  body: { marginBottom: 0 },
});
