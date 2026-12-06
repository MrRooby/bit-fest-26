/**
 * Powiadomienia (`notificationsPage()` z projektu, GET /api/notifications): nowe wiadomości,
 * nowe mediany cen moich przedmiotów i oferty tego, czego szukam. Otwarcie ekranu zapisuje
 * czas obejrzenia, więc znaczek na dzwonku znika; karty nowe od poprzedniego obejrzenia są wyróżnione.
 */
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';

import { LoadState } from '@/features/community/LoadState';
import { useMarkSeen, useNotifications, useNotificationsSeen } from '@/features/notifications/api';
import {
  highlightMarker,
  isNewer,
  nextSeen,
  notificationRoute,
  shouldMarkSeen,
  type AppNotification,
} from '@/features/notifications/logic';
import { NotificationCard } from '@/features/notifications/NotificationCard';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { useWideLayout } from '@/navigation/useWideLayout';

const EMPTY: AppNotification[] = [];

function PhoneNotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const { settings } = useSettings();
  const list = useNotifications();
  const seen = useNotificationsSeen();
  const { mutate: markSeen } = useMarkSeen();

  const items = list.data?.items ?? EMPTY;
  const now = list.data?.now ?? null;
  const seenState = seen.data ?? null;
  const seenReady = seen.isSuccess;

  // Po wejściu na ekran świeża lista (w trybie offline zapytanie jest wyłączone).
  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] });
    }, [queryClient]),
  );

  useEffect(() => {
    if (!focused || !seenReady || !now) return;
    if (shouldMarkSeen(items, seenState, now)) markSeen(nextSeen(seenState, now));
  }, [focused, seenReady, now, items, seenState, markSeen]);

  const marker = useMemo(
    () => (now && seenReady ? highlightMarker(items, seenState, now) : null),
    [items, seenState, now, seenReady],
  );

  return (
    <Screen
      refreshing={list.isRefetching}
      onRefresh={settings.offline ? undefined : () => list.refetch()}
    >
      <Heading title="Powiadomienia" description="Wiadomości, ceny i nowe oferty z warsztatu." />
      {settings.offline ? (
        <OfflineNotice />
      ) : (
        <>
          <LoadState loading={list.isPending} error={list.error} onRetry={() => list.refetch()} />
          {list.isSuccess && items.length === 0 ? (
            <Card notice>
              <AppText bold>Brak powiadomień</AppText>
              <AppText variant="p">
                Tu pojawią się nowe wiadomości, nowe ceny Twoich przedmiotów i oferty tego, czego szukasz.
              </AppText>
            </Card>
          ) : null}
          {items.map((n) => {
            const route = notificationRoute(n);
            return (
              <NotificationCard
                key={n.id}
                notification={n}
                isNew={seenReady && isNewer(n.created_at, marker)}
                onPress={route ? () => router.push(route) : undefined}
              />
            );
          })}
        </>
      )}
    </Screen>
  );
}

export default function NotificationsScreen() {
  return useWideLayout() ? <Redirect href="/" /> : <PhoneNotificationsScreen />;
}
