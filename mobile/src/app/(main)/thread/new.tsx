/** Nowy wątek forum: tytuł, pierwszy post i swobodne tagi (GUI.md 13). */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useCreateThread, useForumTags } from '@/features/community/api';
import {
  addTags,
  cleanText,
  POST_MAX,
  splitTagDraft,
  tagSuggestions,
  TAGS_MAX,
  TITLE_MAX,
} from '@/features/community/logic';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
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
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const popular = useForumTags(!settings.offline);
  const full = tags.length >= TAGS_MAX;
  const suggestions = full ? [] : tagSuggestions((popular.data ?? []).map((t) => t.tag), tags, tagDraft, 6);

  const cleanTitle = cleanText(title, TITLE_MAX);
  const cleanContent = cleanText(content, POST_MAX);

  function submit() {
    if (!cleanTitle || !cleanContent || create.isPending) return;
    create.mutate(
      { title: cleanTitle, content: cleanContent, tags: addTags(tags, tagDraft) },
      {
        onSuccess: (thread) =>
          router.replace({ pathname: '/thread/[id]', params: { id: String(thread.id) } }),
      },
    );
  }

  function typeTags(text: string) {
    const next = splitTagDraft(tags, text);
    setTags(next.tags);
    setTagDraft(next.draft);
  }

  function commitDraft() {
    setTags(addTags(tags, tagDraft));
    setTagDraft('');
  }

  return (
    <Screen>
      <Heading title="Nowy wątek" />
      {settings.offline ? (
        <OfflineNotice />
      ) : (
        <>
          <Field label="Tytuł" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} returnKeyType="next" />
          <Field label="Treść" value={content} onChangeText={setContent} multiline maxLength={POST_MAX} />
          <Field
            label={`Tagi (do ${TAGS_MAX})`}
            value={tagDraft}
            onChangeText={typeTags}
            onSubmitEditing={commitDraft}
            submitBehavior="submit"
            editable={!full}
            autoCapitalize="none"
            placeholder={full ? 'Osiągnięto limit tagów.' : 'np. lutowanie, zasilacz'}
          />
          {tags.length > 0 ? (
            <View style={styles.chips}>
              {tags.map((t) => (
                <Chip
                  key={t}
                  raw
                  active
                  label={`#${t}  ×`}
                  onPress={() => setTags(tags.filter((x) => x !== t))}
                />
              ))}
            </View>
          ) : null}
          {suggestions.length > 0 ? (
            <View style={styles.chips}>
              {suggestions.map((t) => (
                <Chip
                  key={t}
                  raw
                  label={`#${t}`}
                  onPress={() => {
                    setTags(addTags(tags, t));
                    setTagDraft('');
                  }}
                />
              ))}
            </View>
          ) : null}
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

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
});

export default function NewThreadScreen() {
  return useWideLayout() ? <DeskNewThread /> : <PhoneNewThreadScreen />;
}
