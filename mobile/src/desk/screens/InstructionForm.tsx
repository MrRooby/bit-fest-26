/**
 * Nowa instrukcja i edycja na PC: tytuł, potrzebne części z ilością, treść Markdown z podglądem
 * obok, zdjęcia (wysyłane po zapisie). Zapis jak na telefonie: POST albo PATCH `/api/instructions`.
 */
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useComponentSearch, useInstruction, useInvalidateCatalog } from '@/features/catalog/api';
import { addPicked, sameUser, validateInstruction, type FieldErrors, type PickedComponent } from '@/features/catalog/logic';
import type { InstructionInput, InstructionOut } from '@/features/catalog/types';
import { useDebounced } from '@/features/catalog/useDebounced';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { Btn, Crumbs, Empty, Field, Icon, Input, PageHead, QueryGate, Stepper, Txt } from '../ui/kit';
import { DeskMarkdown } from '../ui/markdown';
import { PhotoDrop, usePhotoDrafts } from '../ui/PhotoDrop';

function PartSearch({ onPick }: { onPick: (p: PickedComponent) => void }) {
  const c = useDesk();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const term = useDebounced(q);
  const hits = useComponentSearch(term, 10);
  const items = hits.data?.items ?? [];
  return (
    <View style={{ zIndex: open ? 30 : 1 }}>
      <Input value={q} onChangeText={setQ} onFocus={() => setOpen(true)} placeholder="dodaj komponent z katalogu: oznaczenie, nazwa" />
      {open && q.trim().length >= 2 ? (
        <View style={[st.list, { borderColor: c.contentLine, backgroundColor: c.bg }]}>
          <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            {items.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => {
                  onPick({ component_id: x.id, part_number: x.part_number, name: x.name, quantity: 1 });
                  setQ('');
                  setOpen(false);
                }}
                style={({ hovered }: { hovered?: boolean }) => [st.opt, hovered && { backgroundColor: c.contentSoft }]}>
                <Icon name="chip" size={18} color={c.muted} />
                <Txt bold size={15} color={c.accent}>{x.part_number}</Txt>
                <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>{x.name}</Txt>
              </Pressable>
            ))}
            {!items.length && !hits.isFetching ? <Txt size={14} color={c.muted} style={{ padding: 12 }}>Brak wyników.</Txt> : null}
          </ScrollView>
          <Pressable onPress={() => setOpen(false)} style={[st.opt, { borderTopWidth: 1, borderTopColor: c.line }]}>
            <Txt size={14} color={c.muted}>Zamknij</Txt>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Form({ existing }: { existing: InstructionOut | null }) {
  const c = useDesk();
  const api = useApi();
  const router = useRouter();
  const invalidate = useInvalidateCatalog();
  const drafts = usePhotoDrafts();
  const [title, setTitle] = useState(existing?.title ?? '');
  const [content, setContent] = useState(existing?.content ?? '');
  const [parts, setParts] = useState<PickedComponent[]>(existing?.components.map((p) => ({ ...p })) ?? []);
  const [errors, setErrors] = useState<FieldErrors<'title' | 'content' | 'components'>>({});
  const [failure, setFailure] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const body: InstructionInput = {
        title: title.trim(),
        content,
        components: parts.map((p) => ({ component_id: p.component_id, quantity: p.quantity })),
      };
      const saved = existing
        ? await api<InstructionOut>(`/api/instructions/${existing.id}`, { method: 'PATCH', json: body })
        : await api<InstructionOut>('/api/instructions', { method: 'POST', json: body });
      if (drafts.files.length) await drafts.uploadPhotos('instruction', saved.id);
      return saved;
    },
    onSuccess: async (saved) => {
      await invalidate({ type: 'instruction', id: saved.id });
      router.replace(`/instruction/${saved.id}`);
    },
    onError: (e) => setFailure(describeError(e)),
  });

  function submit() {
    setFailure(null);
    const found = validateInstruction({ title, content }, parts);
    setErrors(found);
    if (!Object.values(found).some(Boolean)) save.mutate();
  }

  const setQty = (id: number, quantity: number) => setParts((l) => l.map((p) => (p.component_id === id ? { ...p, quantity } : p)));
  const bad = !!failure || Object.values(errors).some(Boolean);

  return (
    <View style={[st.form, { borderColor: bad ? c.alert : c.line, backgroundColor: c.panel }]}>
      <Field label="Tytuł">
        <Input value={title} onChangeText={setTitle} maxLength={255} placeholder="np. Migacz LED na NE555" />
        {errors.title ? <Txt size={14} color={c.alert}>{errors.title}</Txt> : null}
      </Field>
      <Field label="Potrzebne części" style={{ zIndex: 20 }}>
        {parts.length ? (
          <View>
            {parts.map((p, k) => (
              <View key={p.component_id} style={[st.part, { borderColor: c.line, backgroundColor: c.bg }, k > 0 && { borderTopWidth: 0 }]}>
                <Txt bold size={17} color={c.accent} style={{ width: 200 }} numberOfLines={1}>{p.part_number}</Txt>
                <Txt size={15} color={c.muted} style={{ flex: 1 }} numberOfLines={1}>{p.name}</Txt>
                <Stepper value={p.quantity} onChange={(v) => setQty(p.component_id, v)} />
                <Btn ghost label="usuń" onPress={() => setParts((l) => l.filter((x) => x.component_id !== p.component_id))} />
              </View>
            ))}
          </View>
        ) : null}
        <PartSearch onPick={(p) => setParts((l) => addPicked(l, p))} />
        {errors.components ? <Txt size={14} color={c.alert}>{errors.components}</Txt> : null}
      </Field>
      <View style={st.md}>
        <Field label="Treść · Markdown" style={{ flex: 1 }}>
          <Input value={content} onChangeText={setContent} multiline spellCheck={false} placeholder="## Kroki" style={{ minHeight: 440 }} />
          {errors.content ? <Txt size={14} color={c.alert}>{errors.content}</Txt> : null}
        </Field>
        <Field label="Podgląd" style={{ flex: 1 }}>
          {content.trim() ? <DeskMarkdown source={content} size={16} /> : <View style={[st.empty, { borderColor: c.line }]}><Empty text="Brak treści." /></View>}
        </Field>
      </View>
      <Field label="Zdjęcia">
        <PhotoDrop drafts={drafts} />
      </Field>
      <View style={st.foot}>
        {failure ? <Txt size={15} color={c.alert} style={{ flex: 1 }}>{failure}</Txt> : <View style={{ flex: 1 }} />}
        <Btn ghost label="Anuluj" href={existing ? `/instruction/${existing.id}` : '/crafting'} />
        <Btn big icon="check" label={existing ? 'Zapisz zmiany' : 'Opublikuj instrukcję'} onPress={submit} busy={save.isPending} />
      </View>
    </View>
  );
}

export function DeskInstructionForm({ id }: { id: number | null }) {
  const { settings } = useSettings();
  const q = useInstruction(id);
  const title = id ? 'Edytuj instrukcję' : 'Nowa instrukcja';
  const head = (
    <>
      <Crumbs items={[{ label: 'Crafting', href: '/crafting' }, { label: id ? 'Edycja instrukcji' : 'Nowa instrukcja' }]} />
      <PageHead title={title} />
    </>
  );

  if (!settings.username) {
    return (
      <DeskPage>
        {head}
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      </DeskPage>
    );
  }

  return (
    <DeskPage>
      {head}
      {id === null ? (
        <Form existing={null} />
      ) : (
        <QueryGate loading={q.isLoading} error={q.error}>
          {q.data ? (
            sameUser(q.data.author.username, settings.username) ? (
              <Form key={q.data.id} existing={q.data} />
            ) : (
              <Empty text="Tylko autor może edytować tę instrukcję." />
            )
          ) : null}
        </QueryGate>
      )}
    </DeskPage>
  );
}

const st = StyleSheet.create({
  form: { padding: 28, gap: 22, borderWidth: 1 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8, paddingHorizontal: 16, borderWidth: 1 },
  list: { position: 'absolute', top: '100%', left: 0, right: 0, borderWidth: 1, zIndex: 40 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12 },
  md: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  empty: { borderWidth: 1, padding: 20 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
