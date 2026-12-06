/** Wątek forum (GUI.md 13, `threadDetail()` z projektu): posty, odpowiedź, edycja i usuwanie własnych. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { ApiError, describeError } from '@/api/client';
import { usePostMutations, useThread } from '@/features/community/api';
import { LoadState } from '@/features/community/LoadState';
import { cleanText, POST_MAX } from '@/features/community/logic';
import { PostCard } from '@/features/community/PostCard';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { DeskThread } from '@/desk/screens/Thread';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = Number(Array.isArray(id) ? id[0] : id);
  const router = useRouter();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const thread = useThread(threadId);
  const { add, edit, remove } = usePostMutations(threadId);
  const [reply, setReply] = useState('');

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Forum" />
        <OfflineNotice />
      </Screen>
    );
  }

  const notFound = !Number.isFinite(threadId) || (thread.error instanceof ApiError && thread.error.status === 404);
  if (notFound || !thread.data) {
    return (
      <Screen>
        <Heading title="Forum" />
        {notFound ? (
          <Card notice>
            <AppText variant="p">Nie ma takiego wątku.</AppText>
          </Card>
        ) : (
          <LoadState loading={thread.isPending} error={thread.error} onRetry={() => thread.refetch()} />
        )}
      </Screen>
    );
  }

  const { posts } = thread.data;
  const replyText = cleanText(reply, POST_MAX);

  function sendReply() {
    if (!replyText || add.isPending) return;
    add.mutate(replyText, { onSuccess: () => setReply('') });
  }

  return (
    <Screen refreshing={thread.isRefetching} onRefresh={() => thread.refetch()}>
      <Heading title={thread.data.title} raw />
      {thread.data.tags.length > 0 ? (
        <AppText variant="meta" raw color={colors.accent} style={{ marginBottom: 10 }}>
          {thread.data.tags.map((t) => `#${t}`).join('  ')}
        </AppText>
      ) : null}
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          mine={post.author === settings.username}
          onlyPost={posts.length === 1}
          onSave={(content) => edit.mutateAsync({ id: post.id, content })}
          onDelete={async () => {
            const lastPost = posts.length === 1;
            await remove.mutateAsync({ id: post.id, lastPost });
            if (lastPost) router.back();
          }}
        />
      ))}

      <Field
        label="Twoja odpowiedź"
        value={reply}
        onChangeText={(text) => {
          setReply(text);
          if (add.error) add.reset();
        }}
        multiline
        maxLength={POST_MAX}
      />
      {add.error ? (
        <AppText variant="small" raw color={colors.red} style={{ marginTop: 5 }}>
          {describeError(add.error)}
        </AppText>
      ) : null}
      <Button
        label="Dodaj odpowiedź"
        onPress={sendReply}
        loading={add.isPending}
        disabled={!replyText}
        style={{ marginTop: 10 }}
      />
    </Screen>
  );
}

export default function ThreadScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const wide = useWideLayout();
  return wide ? <DeskThread id={Number(params.id)} /> : <PhoneThreadScreen />;
}
