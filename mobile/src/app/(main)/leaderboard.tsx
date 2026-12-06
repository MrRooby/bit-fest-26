/**
 * Ranking (GUI.md ekran 20): pozycja, nick, poziom i punkty, malejąco po punktach.
 * Wiersz wybranego użytkownika jest wyróżniony; „Pokaż więcej” dociąga kolejne strony.
 */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { UserAvatar } from '@/ui/UserAvatar';

import { ErrorCard, Loading, LoadMore } from '@/features/catalog/components/StateViews';
import { useLeaderboard, type LeaderboardEntry } from '@/features/profile/api';
import { formatNumber, isMe, levelLabel } from '@/features/profile/logic';
import { DeskRanking } from '@/desk/screens/Ranking';
import { useWideLayout } from '@/navigation/useWideLayout';

function Row({ entry, me, last, onPress }: { entry: LeaderboardEntry; me: boolean; last: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={entry.username}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: 1, borderBottomColor: colors.line },
        me && { backgroundColor: colors.highlight, borderLeftWidth: 3, borderLeftColor: colors.accent },
        pressed && { backgroundColor: colors.panel2 },
      ]}
    >
      <AppText raw bold color={colors.accent} style={styles.position}>
        {`#${entry.position}`}
      </AppText>
      <UserAvatar username={entry.username} avatarUrl={entry.avatar_url} size={34} />
      <View style={styles.name}>
        <AppText raw bold color={me ? colors.accent : colors.text} numberOfLines={1} style={styles.nick}>
          {entry.username}
        </AppText>
        <AppText variant="small">{levelLabel(entry.level)}</AppText>
      </View>
      <AppText raw style={styles.points}>{`${formatNumber(entry.points)} ${t('pkt')}`}</AppText>
    </Pressable>
  );
}

function PhoneLeaderboardScreen() {
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const board = useLeaderboard();

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Ranking" />
        <OfflineNotice />
      </Screen>
    );
  }

  const entries = board.data?.pages.flatMap((page) => page.items) ?? [];
  const mine = entries.find((e) => isMe(e, settings.username));

  return (
    <Screen refreshing={board.isRefetching && !board.isFetchingNextPage} onRefresh={() => board.refetch()}>
      <Heading title="Ranking" />
      {mine ? <AppText raw variant="p">{`${t('Twoje miejsce')}: #${mine.position}`}</AppText> : null}
      {board.isPending ? <Loading /> : null}
      {board.isError ? <ErrorCard error={board.error} onRetry={() => board.refetch()} /> : null}
      {board.data && entries.length === 0 ? <AppText variant="p">Brak użytkowników.</AppText> : null}
      {entries.length > 0 ? (
        <Card style={styles.list}>
          {entries.map((entry, index) => (
            <Row
              key={entry.username}
              entry={entry}
              me={isMe(entry, settings.username)}
              last={index === entries.length - 1}
              onPress={() => router.push({ pathname: '/person/[username]', params: { username: entry.username } })}
            />
          ))}
        </Card>
      ) : null}
      {board.hasNextPage ? <LoadMore onPress={() => board.fetchNextPage()} loading={board.isFetchingNextPage} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 0, paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, minHeight: 52 },
  position: { width: 40, fontSize: 12 },
  name: { flex: 1, minWidth: 0 },
  nick: { fontSize: 12 },
  points: { fontSize: 11 },
});

export default function LeaderboardScreen() {
  return useWideLayout() ? <DeskRanking /> : <PhoneLeaderboardScreen />;
}
