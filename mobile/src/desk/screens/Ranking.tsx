/** Ranking na PC: pozycja, awatar, nick, poziom, pasek względem lidera i punkty; mój wiersz wyróżniony. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { sameUser } from '@/features/catalog/logic';
import { useLeaderboard } from '@/features/profile/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { Avatar, Empty, PageHead, QueryGate, Txt } from '../ui/kit';
import { useAllPages } from '../ui/pages';

export function DeskRanking() {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const board = useLeaderboard();
  useAllPages(board);
  const list = board.data?.pages.flatMap((p) => p.items) ?? [];
  const max = list[0]?.points || 1;

  return (
    <DeskPage>
      <PageHead title="Ranking" />
      <QueryGate loading={board.isLoading} error={board.error}>
        {list.length === 0 ? (
          <Empty text="Brak użytkowników." />
        ) : (
          <View style={{ gap: 8 }}>
            {list.map((r) => {
              const mine = sameUser(r.username, settings.username);
              return (
                <Pressable
                  key={r.username}
                  onPress={() => router.push(mine ? '/profile' : `/person/${encodeURIComponent(r.username)}`)}
                  style={({ hovered }: { hovered?: boolean }) => [
                    st.line,
                    { borderColor: mine ? c.accentLine : hovered ? c.contentLine : c.line, backgroundColor: mine ? c.accentSoft : c.panel },
                  ]}>
                  <Txt bold size={32} color={r.position <= 3 ? c.accent : c.muted} style={{ width: 60 }}>{r.position}</Txt>
                  <Avatar name={r.username} size={52} />
                  <View style={st.who}>
                    <Txt bold size={20} numberOfLines={1}>{r.username}</Txt>
                    <Txt size={14} color={c.muted}>{`Poziom ${r.level}${mine ? ' · to Ty' : ''}`}</Txt>
                  </View>
                  <View style={[st.bar, { backgroundColor: c.line }]}>
                    <View style={[st.fill, { width: `${Math.round((r.points / max) * 100)}%`, backgroundColor: mine ? c.accent : c.content }]} />
                  </View>
                  <Txt bold size={20} color={c.accent} style={st.pts}>{`${r.points} pkt`}</Txt>
                </Pressable>
              );
            })}
          </View>
        )}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 16, paddingHorizontal: 22, borderWidth: 1 },
  who: { width: 260, gap: 2 },
  bar: { flex: 1, height: 10 },
  fill: { height: 10 },
  pts: { width: 110, textAlign: 'right' },
});
