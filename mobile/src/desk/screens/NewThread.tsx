/** Nowy wątek forum na PC: tytuł, pierwszy post i swobodne tagi z podpowiedziami. */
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

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { Btn, Chip, Crumbs, Empty, Field, Input, PageHead, Txt } from '../ui/kit';

export function DeskNewThread() {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const create = useCreateThread();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const popular = useForumTags();
  const full = tags.length >= TAGS_MAX;
  const suggestions = full ? [] : tagSuggestions((popular.data ?? []).map((t) => t.tag), tags, tagDraft);
  const cleanTitle = cleanText(title, TITLE_MAX);
  const cleanContent = cleanText(content, POST_MAX);

  function submit() {
    if (!cleanTitle || !cleanContent || create.isPending) return;
    const allTags = addTags(tags, tagDraft);
    create.mutate(
      { title: cleanTitle, content: cleanContent, tags: allTags },
      { onSuccess: (t) => router.replace(`/thread/${t.id}`) },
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
    <DeskPage>
      <Crumbs items={[{ label: 'Forum', href: '/forum' }, { label: 'Nowy wątek' }]} />
      <PageHead title="Nowy wątek" />
      {!settings.username ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      ) : (
        <View style={[st.form, { borderColor: c.line, backgroundColor: c.panel }]}>
          <Field label="Tytuł">
            <Input value={title} onChangeText={setTitle} maxLength={TITLE_MAX} placeholder="np. Jak bezpiecznie wylutować układy QFN?" />
          </Field>
          <Field label="Pierwszy post">
            <Input multiline value={content} onChangeText={setContent} maxLength={POST_MAX} placeholder="Opisz, z czym walczysz albo czym chcesz się podzielić." style={{ minHeight: 275 }} />
          </Field>
          <Field label={`Tagi (do ${TAGS_MAX})`}>
            <View style={{ gap: 10 }}>
              {tags.length > 0 ? (
                <View style={st.chips}>
                  {tags.map((t) => (
                    <Chip key={t} active label={`#${t}  ×`} onPress={() => setTags(tags.filter((x) => x !== t))} />
                  ))}
                </View>
              ) : null}
              <Input
                value={tagDraft}
                onChangeText={typeTags}
                onSubmitEditing={commitDraft}
                submitBehavior="submit"
                editable={!full}
                placeholder={full ? 'Osiągnięto limit tagów.' : 'np. lutowanie, zasilacz (przecinek albo Enter dodaje tag)'}
                aria-label="Tagi"
              />
              {suggestions.length > 0 ? (
                <View style={st.chips}>
                  <Txt size={14} color={c.muted}>Podpowiedzi:</Txt>
                  {suggestions.map((t) => (
                    <Chip key={t} label={`#${t}`} onPress={() => { setTags(addTags(tags, t)); setTagDraft(''); }} />
                  ))}
                </View>
              ) : null}
            </View>
          </Field>
          {create.error ? <Txt size={15} color={c.alert}>{describeError(create.error)}</Txt> : null}
          <View style={st.foot}>
            <Btn ghost big label="Anuluj" href="/forum" style={st.footBtn} />
            <Btn big icon="send" label="Utwórz wątek" onPress={submit} busy={create.isPending} disabled={!cleanTitle || !cleanContent} style={st.footBtn} />
          </View>
        </View>
      )}
    </DeskPage>
  );
}

const st = StyleSheet.create({
  form: { gap: 22, paddingVertical: 26, paddingHorizontal: 28, borderWidth: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  footBtn: { minWidth: 200 },
});
