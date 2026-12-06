/** Forum na PC: wyszukiwarka, filtr tagów, sortowanie i lista wątków. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useForumTags, useThreads, type ThreadSort } from '@/features/community/api';
import { filterTags, THREAD_SORTS } from '@/features/community/logic';
import { useDebounced } from '@/features/catalog/useDebounced';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import { Btn, Chip, Empty, Icon, PageHead, QueryGate, Seg, Tag, Txt } from '../ui/kit';
import { SearchBar } from '../ui/SearchBar';

const SORT_OPTIONS = THREAD_SORTS.map((o) => ({ key: o.value, label: o.label }));

export function DeskForum() {
  const c = useDesk();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<ThreadSort>('active');
  const search = useDebounced(q.trim());
  const threads = useThreads({ tag, q: search, sort });
  const popular = useForumTags();
  const tags = filterTags((popular.data ?? []).map((t) => t.tag), tag);
  const items = threads.data?.items ?? [];
  const filtered = !!search || !!tag || sort === 'unanswered';

  return (
    <DeskPage>
      <PageHead title="Forum">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj w tytułach i tagach" />
        <View style={{ flex: 1 }} />
        <Btn icon="plus" label="Nowy wątek" href="/thread/new" />
      </PageHead>
      <View style={st.filters}>
        <Seg<ThreadSort> options={SORT_OPTIONS} value={sort} onChange={setSort} />
        <View style={st.tags}>
          <Chip label="Wszystkie" active={!tag} onPress={() => setTag(null)} />
          {tags.map((t) => (
            <Chip key={t} label={`#${t}`} active={tag === t} onPress={() => setTag(tag === t ? null : t)} />
          ))}
        </View>
      </View>
      <QueryGate loading={threads.isLoading} error={threads.error}>
        {items.length === 0 ? (
          <Empty text={filtered ? 'Brak pasujących wątków.' : 'Brak wątków.'} />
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
                  {t.tags.length > 0 ? (
                    <View style={st.cardTags}>
                      {t.tags.map((name) => (
                        <Tag key={name} label={`#${name}`} tone={name === tag ? c.content : undefined} />
                      ))}
                    </View>
                  ) : null}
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
  filters: { gap: 14, marginBottom: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', borderWidth: 1, minHeight: 98 },
  ic: { width: 64, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1 },
  body: { flex: 1, justifyContent: 'center', gap: 6, paddingVertical: 16, paddingHorizontal: 22, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  side: { minWidth: 142, alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 24, borderLeftWidth: 1 },
});
