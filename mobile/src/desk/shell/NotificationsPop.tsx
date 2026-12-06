/** Powiadomienia pod dzwonkiem (`/api/notifications`): wiadomości, nowe mediany, nowe ogłoszenia. */
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useMarkSeen, useNotifications, useNotificationsSeen } from '@/features/notifications/api';
import { isNewer, nextSeen, notificationRoute, type AppNotification } from '@/features/notifications/logic';
import { useSettings } from '@/settings/SettingsProvider';

import { DESK, useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import type { IconName } from '../ui/icons';
import { Btn, Icon, Txt } from '../ui/kit';

const ICON: Record<AppNotification['type'], IconName> = { message: 'message', price: 'tag', listing: 'market' };

export function NotificationsPop({ top, onClose }: { top: number; onClose: () => void }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const list = useNotifications();
  const seen = useNotificationsSeen();
  const markSeen = useMarkSeen();
  const marker = seen.data?.seenAt;
  const items = list.data?.items ?? [];

  // Zamknięcie okienka zapisuje obejrzenie: znaczek na dzwonku znika.
  useEffect(() => {
    return () => {
      if (list.data && seen.isSuccess) markSeen.mutate(nextSeen(seen.data ?? null, list.data.now));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data?.now, seen.isSuccess]);

  const tone = (t: AppNotification['type']) => (t === 'price' ? c.good : t === 'listing' ? c.accent : c.content);

  return (
    <View style={[st.pop, { top, borderColor: c.accentLine, backgroundColor: c.bg }]}>
      <View style={[st.head, { borderBottomColor: c.line }]}>
        <Txt caps size={13} color={c.content}>Powiadomienia</Txt>
        <Txt size={13} color={c.muted}>{items.length}</Txt>
      </View>
      {!settings.username ? (
        <View style={{ padding: 18, gap: 12 }}>
          <Txt size={15} color={c.muted}>Brak użytkownika.</Txt>
          <Btn label="Wybierz użytkownika" icon="user" ghost href="/start" />
        </View>
      ) : items.length === 0 ? (
        <Txt size={15} color={c.muted} style={{ padding: 18 }}>{list.isLoading ? '…' : 'Nic nowego.'}</Txt>
      ) : (
        <ScrollView style={{ maxHeight: 520 }}>
          {items.map((n) => {
            const fresh = isNewer(n.created_at, marker);
            const route = notificationRoute(n);
            return (
              <Pressable
                key={n.id}
                onPress={() => {
                  onClose();
                  if (route) router.push(route);
                }}
                style={({ hovered }: { hovered?: boolean }) => [
                  st.item,
                  { borderBottomColor: c.line },
                  fresh && { backgroundColor: c.contentSoft, borderLeftColor: c.content, borderLeftWidth: 3 },
                  hovered && { backgroundColor: c.panel2 },
                ]}>
                <Icon name={ICON[n.type]} size={24} color={tone(n.type)} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Txt bold size={16}>{n.title}</Txt>
                  <Txt size={15}>{n.body}</Txt>
                  <Txt size={13} color={c.dim}>{formatDate(n.created_at, true)}</Txt>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  pop: { position: 'absolute', right: DESK.navWidth + 10, width: 480, borderWidth: 1, zIndex: 50 },
  head: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  item: { flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 18, borderBottomWidth: 1 },
});
