/** Nowy wątek forum: tytuł i pierwszy post (GUI.md 13). */
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { describeError } from '@/api/client';
import { useCreateThread } from '@/features/community/api';
import { cleanText, POST_MAX, TITLE_MAX } from '@/features/community/logic';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { DeskNewThread } from '@/desk/screens/NewThread';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneNewThreadScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const create = useCreateThread();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const cleanTitle = cleanText(title, TITLE_MAX);
  const cleanContent = cleanText(content, POST_MAX);

  function submit() {
    if (!cleanTitle || !cleanContent || create.isPending) return;
    create.mutate(
      { title: cleanTitle, content: cleanContent },
      {
        onSuccess: (thread) =>
          router.replace({ pathname: '/thread/[id]', params: { id: String(thread.id) } }),
      },
    );
  }

  return (
    <Screen>
      <Heading title="Nowy wątek" description="Zapytaj społeczność albo podziel się doświadczeniem." />
      {settings.offline ? (
        <OfflineNotice />
      ) : (
        <>
          <Field label="Tytuł" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} returnKeyType="next" />
          <Field label="Treść" value={content} onChangeText={setContent} multiline maxLength={POST_MAX} />
          {create.error ? (
            <AppText variant="small" raw color={colors.red} style={{ marginTop: 5 }}>
              {describeError(create.error)}
            </AppText>
          ) : null}
          <Button
            label="Utwórz wątek"
            onPress={submit}
            loading={create.isPending}
            disabled={!cleanTitle || !cleanContent}
            style={{ marginTop: 14 }}
          />
        </>
      )}
    </Screen>
  );
}

export default function NewThreadScreen() {
  return useWideLayout() ? <DeskNewThread /> : <PhoneNewThreadScreen />;
}
