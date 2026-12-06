/** Forum na PC: wyszukiwarka i lista wątków (ostatnio aktywne pierwsze). */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useThreads } from '@/features/community/api';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import { Btn, Empty, Icon, PageHead, QueryGate, Txt } from '../ui/kit';
import { SearchBar } from '../ui/SearchBar';

export function DeskForum() {
  const c = useDesk();
  const router = useRouter();
  const [q, setQ] = useState('');
  const threads = useThreads();
  const needle = q.trim().toLowerCase();
  const items = (threads.data?.items ?? []).filter(
    (t) => !needle || t.title.toLowerCase().includes(needle) || t.author.toLowerCase().includes(needle),
  );

  return (
    <DeskPage>
      <PageHead title="Forum">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj wątku" />
        <View style={{ flex: 1 }} />
        <Btn icon="plus" label="Nowy wątek" href="/thread/new" />
      </PageHead>
      <QueryGate loading={threads.isLoading} error={threads.error}>
        {items.length === 0 ? (
          <Empty text={needle ? 'Brak pasujących wątków.' : 'Brak wątków.'} />
        ) : (
          <View style={{ gap: 12 }}>
            {items.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => router.push(`/thread/${t.id}`)}
                style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                <View style={[st.ic, { borderRightColor: c.line }]}>
                  <Icon name="message" size={26} color={c.content} />
                </View>
                <View style={st.body}>
                  <Txt bold size={20} numberOfLines={1}>{t.title}</Txt>
                  <View style={st.meta}>
                    <Icon name="user" size={15} color={c.muted} />
                    <Txt size={15} color={c.muted}>{`${t.author} · ${formatDate(t.created_at)}`}</Txt>
                  </View>
                </View>
                <View style={[st.side, { borderLeftColor: c.line }]}>
                  <Txt caps size={12} color={c.muted}>odpowiedzi</Txt>
                  <Txt bold size={20} color={c.accent}>{t.reply_count}</Txt>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: 1, minHeight: 98 },
  ic: { width: 64, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1 },
  body: { flex: 1, justifyContent: 'center', gap: 6, paddingVertical: 16, paddingHorizontal: 22, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { minWidth: 142, alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 24, borderLeftWidth: 1 },
});
