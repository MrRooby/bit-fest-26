/** Wątek forum na PC: posty z kolumną autora, edycja i usuwanie własnych postów, odpowiedź. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError, describeError } from '@/api/client';
import { usePostMutations, useThread, type Post } from '@/features/community/api';
import { cleanText, POST_MAX, wasEdited } from '@/features/community/logic';
import { useMe } from '@/features/profile/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import { Btn, Crumbs, Empty, Icon, Input, PageHead, QueryGate, Tag, Txt, UserCard } from '../ui/kit';

type Mutations = ReturnType<typeof usePostMutations>;

function PostItem({ post, index, mine, onlyPost, m }: { post: Post; index: number; mine: boolean; onlyPost: boolean; m: Mutations }) {
  const c = useDesk();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.content);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<'edit' | 'remove' | null>(null);
  const text = cleanText(draft, POST_MAX);

  async function save() {
    if (!text) return;
    setBusy('edit');
    setError(null);
    try {
      await m.edit.mutateAsync({ id: post.id, content: text });
      setEditing(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy('remove');
    setError(null);
    try {
      await m.remove.mutateAsync({ id: post.id, lastPost: onlyPost });
      if (onlyPost) router.replace('/forum');
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  }

  const meta = [formatDate(post.created_at, true), index > 0 ? `odpowiedź ${index}` : null, wasEdited(post) ? 'edytowano' : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[st.post, { borderColor: mine ? c.accentLine : index === 0 ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <View style={[st.who, { borderRightColor: c.line }]}>
        <UserCard plain username={post.author} level={post.author_level} />
        {index === 0 ? (
          <View style={{ paddingHorizontal: 12 }}>
            <Tag label="autor wątku" />
          </View>
        ) : null}
      </View>
      <View style={st.body}>
        <View style={st.bodyTop}>
          <Txt size={14} color={c.muted}>{meta}</Txt>
          {mine && !editing ? (
            <View style={st.actions}>
              {confirm ? (
                <>
                  <Txt size={14} color={c.alert}>{onlyPost ? 'Usunąć post i wątek?' : 'Usunąć post?'}</Txt>
                  <Btn ghost label="Anuluj" onPress={() => setConfirm(false)} style={st.small} />
                  <Btn icon="trash" label="Usuń" onPress={remove} busy={busy === 'remove'} style={st.small} />
                </>
              ) : (
                <>
                  <Btn ghost icon="pencil" label="Edytuj" onPress={() => { setDraft(post.content); setEditing(true); }} style={st.small} />
                  <Btn ghost icon="trash" label="Usuń" onPress={() => setConfirm(true)} style={st.small} />
                </>
              )}
            </View>
          ) : null}
        </View>
        {editing ? (
          <View style={{ gap: 10 }}>
            <Input multiline value={draft} onChangeText={setDraft} maxLength={POST_MAX} aria-label="Treść posta" />
            <View style={st.actions}>
              <Btn ghost label="Anuluj" onPress={() => { setEditing(false); setError(null); }} />
              <Btn icon="check" label="Zapisz" onPress={save} busy={busy === 'edit'} disabled={!text} />
            </View>
          </View>
        ) : (
          <Txt size={17}>{post.content}</Txt>
        )}
        {error ? <Txt size={14} color={c.alert}>{describeError(error)}</Txt> : null}
      </View>
    </View>
  );
}

export function DeskThread({ id }: { id: number }) {
  const c = useDesk();
  const { settings } = useSettings();
  const thread = useThread(id);
  const me = useMe();
  const m = usePostMutations(id);
  const [reply, setReply] = useState('');
  const replyText = cleanText(reply, POST_MAX);

  const notFound = !Number.isFinite(id) || (thread.error instanceof ApiError && thread.error.status === 404);
  if (notFound) {
    return (
      <DeskPage>
        <Crumbs items={[{ label: 'Forum', href: '/forum' }]} />
        <Empty text="Nie ma takiego wątku." />
      </DeskPage>
    );
  }

  const t = thread.data;

  function send() {
    if (!replyText || m.add.isPending) return;
    m.add.mutate(replyText, { onSuccess: () => setReply('') });
  }

  return (
    <DeskPage>
      <Crumbs items={[{ label: 'Forum', href: '/forum' }, { label: t?.title ?? '' }]} />
      <QueryGate loading={thread.isLoading} error={thread.error}>
        {t ? (
          <>
            <PageHead title={t.title}>
              <View style={{ flex: 1 }} />
              <View style={st.meta}>
                <Icon name="user" size={15} color={c.muted} />
                <Txt size={15} color={c.muted}>{`${t.author} · ${formatDate(t.created_at)} · ${t.posts.length - 1} odpowiedzi`}</Txt>
              </View>
            </PageHead>
            {t.tags.length > 0 ? (
              <View style={st.tags}>
                {t.tags.map((name) => (
                  <Tag key={name} label={`#${name}`} />
                ))}
              </View>
            ) : null}
            <View style={{ gap: 12 }}>
              {t.posts.map((p, k) => (
                <PostItem key={p.id} post={p} index={k} mine={!!settings.username && p.author === settings.username} onlyPost={t.posts.length === 1} m={m} />
              ))}
            </View>
            {settings.username ? (
              <View style={[st.post, st.reply, { borderColor: c.accentLine, backgroundColor: c.panel }]}>
                <View style={[st.who, { borderRightColor: c.line }]}>
                  <UserCard plain username={settings.username} level={me.data?.level} points={me.data?.points} />
                </View>
                <View style={st.body}>
                  <Input
                    multiline
                    value={reply}
                    onChangeText={(v) => {
                      setReply(v);
                      if (m.add.error) m.add.reset();
                    }}
                    maxLength={POST_MAX}
                    placeholder="Twoja odpowiedź…"
                    aria-label="Odpowiedź"
                    style={{ minHeight: 130 }}
                  />
                  <View style={[st.actions, { justifyContent: 'flex-end' }]}>
                    {m.add.error ? <Txt size={14} color={c.alert} style={{ flex: 1 }}>{describeError(m.add.error)}</Txt> : null}
                    <Btn icon="send" label="Odpowiedz" onPress={send} busy={m.add.isPending} disabled={!replyText} />
                  </View>
                </View>
              </View>
            ) : (
              <View style={{ marginTop: 22, gap: 12, alignItems: 'flex-start' }}>
                <Empty text="Brak użytkownika." />
                <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
              </View>
            )}
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  post: { flexDirection: 'row', borderWidth: 1 },
  reply: { marginTop: 22, borderStyle: 'dashed' },
  who: { width: 300, paddingVertical: 6, paddingHorizontal: 4, gap: 4, borderRightWidth: 1 },
  body: { flex: 1, gap: 10, paddingVertical: 18, paddingHorizontal: 24, minWidth: 0 },
  bodyTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  small: { paddingVertical: 5, paddingHorizontal: 10 },
});
