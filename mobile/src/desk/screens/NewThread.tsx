/** Nowy wątek forum na PC: tytuł i pierwszy post. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useCreateThread } from '@/features/community/api';
import { cleanText, POST_MAX, TITLE_MAX } from '@/features/community/logic';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { Btn, Crumbs, Empty, Field, Input, PageHead, Txt } from '../ui/kit';

export function DeskNewThread() {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const create = useCreateThread();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const cleanTitle = cleanText(title, TITLE_MAX);
  const cleanContent = cleanText(content, POST_MAX);

  function submit() {
    if (!cleanTitle || !cleanContent || create.isPending) return;
    create.mutate({ title: cleanTitle, content: cleanContent }, { onSuccess: (t) => router.replace(`/thread/${t.id}`) });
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
  foot: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  footBtn: { minWidth: 200 },
});
