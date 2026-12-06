/** Społeczność z projektu: Czat (rozmowy przy ogłoszeniach z backendu) i Forum. */
import { Redirect, useRouter } from 'expo-router';
import { ChevronRight, MessageSquarePlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DuckChatter } from '@/duck/DuckChatter';
import { Dropdown, type DropdownOption } from '@/features/catalog/components/Dropdown';
import { useDebounced } from '@/features/catalog/useDebounced';
import {
  useConversations,
  useForumTags,
  useListingRefs,
  useThreads,
  useUnreadCount,
  type Conversation,
  type ThreadSort,
} from '@/features/community/api';
import { ConversationRow } from '@/features/community/ConversationRow';
import { LoadState } from '@/features/community/LoadState';
import { chatRouteParams, filterTags, formatWhen, repliesLabel, THREAD_SORTS } from '@/features/community/logic';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chip, Chips } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { useWideLayout } from '@/navigation/useWideLayout';

type Mode = 'chat' | 'forum';

export function PhoneForumScreen({ initialMode = 'forum' }: { initialMode?: Mode }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>(initialMode);
  const conversations = useConversations(mode === 'chat');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<ThreadSort>('active');
  const search = useDebounced(q.trim());
  const threads = useThreads({ tag, q: search, sort }, mode === 'forum');
  const popularTags = useForumTags(mode === 'forum');
  const tagOptions = filterTags((popularTags.data ?? []).map((t) => t.tag), tag);
  const tagDropdownOptions: DropdownOption<string>[] = [
    { value: '', label: 'Wszystkie' },
    ...tagOptions.map((item) => ({ value: item, label: `#${item}`, raw: true })),
  ];
  const filtered = !!search || !!tag || sort === 'unanswered';
  const unread = useUnreadCount();

  const items = useMemo(() => conversations.data?.items ?? [], [conversations.data]);
  const listingIds = useMemo(() => [...new Set(items.map((c) => c.listing_id))], [items]);
  const listings = useListingRefs(listingIds);

  const unreadCount = unread.data ?? 0;
  const options = [
    { value: 'forum' as const, label: 'Forum' },
    { value: 'chat' as const, label: unreadCount > 0 ? `Czat (${unreadCount})` : 'Czat' },
  ];

  function openChat(conversation: Conversation) {
    router.push({
      pathname: '/chat/[listingId]',
      params: chatRouteParams(conversation, listings.get(conversation.listing_id), settings.username),
    });
  }

  const active = mode === 'chat' ? conversations : threads;
  const refresh = () => {
    active.refetch();
    if (mode === 'chat') unread.refetch();
    else popularTags.refetch();
  };

  return (
    <Screen refreshing={active.isRefetching} onRefresh={settings.offline ? undefined : refresh}>
      <Heading title="Forum" />
      <Chips options={options} value={mode} onChange={setMode} />
      {settings.offline ? (
        <OfflineNotice />
      ) : mode === 'chat' ? (
        <>
          <Card
            highlighted
            accessibilityLabel="AI Kaczka — Kwa! Porozmawiajmy o elektronice."
            onPress={() => router.push('/duck-chat')}
            style={[styles.duckCard, { backgroundColor: colors.panel2, borderColor: colors.accent }]}
          >
            <View style={styles.duckRow}>
              <View style={[styles.duckAvatar, { borderColor: colors.accent, backgroundColor: colors.highlight }]}>
                <DuckChatter mode="idle" size={40} />
              </View>
              <View style={styles.duckText}>
                <AppText variant="title" bold>
                  AI Kaczka
                </AppText>
                <AppText variant="meta">Kwa! Porozmawiajmy o elektronice.</AppText>
              </View>
              <ChevronRight size={18} color={colors.accent} />
            </View>
          </Card>
          <LoadState loading={conversations.isPending} error={conversations.error} onRetry={refresh} />
          {conversations.isSuccess && items.length === 0 ? (
            <Card notice>
              <AppText bold>Nie masz jeszcze rozmów</AppText>
              <AppText variant="p">
                Rozmowę zaczyna się z ogłoszenia w Markecie: otwórz ogłoszenie i napisz do wystawiającego.
              </AppText>
              <Button label="Przejdź do Marketu" variant="secondary" onPress={() => router.navigate('/market')} />
            </Card>
          ) : null}
          {items.map((conversation) => (
            <ConversationRow
              key={`${conversation.listing_id}:${conversation.with_username}`}
              conversation={conversation}
              me={settings.username}
              onPress={() => openChat(conversation)}
            />
          ))}
        </>
      ) : (
        <>
          <View style={styles.actions}>
            <Button label="Nowy wątek" icon={MessageSquarePlus} onPress={() => router.push('/thread/new')} />
          </View>
          <Field
            value={q}
            onChangeText={setQ}
            placeholder="Szukaj w tytułach i tagach"
            returnKeyType="search"
            accessibilityLabel="Szukaj wątku"
          />
          <Dropdown compact label="Sortowanie" value={sort} options={THREAD_SORTS} onChange={setSort} />
          {tagDropdownOptions.length > 3 ? (
            <Dropdown
              compact
              label="Tag"
              value={tag ?? ''}
              options={tagDropdownOptions}
              onChange={(v) => setTag(v || null)}
            />
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tagScroll}
              contentContainerStyle={styles.tagRow}
            >
              <Chip label="Wszystkie" active={!tag} onPress={() => setTag(null)} />
              {tagOptions.map((t) => (
                <Chip key={t} raw label={`#${t}`} active={tag === t} onPress={() => setTag(tag === t ? null : t)} />
              ))}
            </ScrollView>
          )}
          <LoadState loading={threads.isPending} error={threads.error} onRetry={refresh} />
          {threads.isSuccess && threads.data.items.length === 0 ? (
            <AppText variant="p">
              {filtered ? 'Brak pasujących wątków.' : 'Nie ma jeszcze wątków. Zacznij pierwszy.'}
            </AppText>
          ) : null}
          {threads.data?.items.map((thread) => (
            <Card
              key={thread.id}
              accessibilityLabel={thread.title}
              onPress={() => router.push({ pathname: '/thread/[id]', params: { id: String(thread.id) } })}
            >
              <AppText variant="title" raw>
                {thread.title}
              </AppText>
              <AppText variant="meta">
                <AppText variant="meta" raw>
                  {thread.author}
                </AppText>
                {` · ${repliesLabel(thread.reply_count)} · `}
                <AppText variant="meta" raw>
                  {formatWhen(thread.last_post_at)}
                </AppText>
              </AppText>
              {thread.tags.length > 0 ? (
                <AppText variant="meta" raw color={colors.accent}>
                  {thread.tags.map((t) => `#${t}`).join('  ')}
                </AppText>
              ) : null}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  tagScroll: { flexGrow: 0, marginBottom: 12 },
  tagRow: { gap: 6 },
  duckCard: { borderWidth: 2 },
  duckRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  duckAvatar: { width: 46, height: 46, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  duckText: { flex: 1, minWidth: 0 },
});

export default function CommunityScreen() {
  return useWideLayout() ? <Redirect href="/forum" /> : <PhoneForumScreen initialMode="chat" />;
}
