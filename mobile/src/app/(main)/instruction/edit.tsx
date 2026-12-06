/**
 * Nowa instrukcja i edycja (`formPage()` z projektu, GUI.md ekran 12): tytuł, treść Markdown
 * z podglądem, potrzebne komponenty z ilością, zdjęcia. `?id=` = edycja (tylko autor).
 */
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import type { LocalPhoto } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';

import { useInstruction, useInvalidateCatalog } from '@/features/catalog/api';
import { ComponentPicker } from '@/features/catalog/components/ComponentPicker';
import { SubmitBar } from '@/features/catalog/components/FormParts';
import { MarkdownView } from '@/features/catalog/components/MarkdownView';
import { PhotoDrafts, uploadDrafts } from '@/features/catalog/components/PhotoDrafts';
import { ErrorCard, Loading, OfflineScreen } from '@/features/catalog/components/StateViews';
import {
  addPicked,
  routeId,
  sameUser,
  validateInstruction,
  type FieldErrors,
  type InstructionForm,
  type PickedComponent,
} from '@/features/catalog/logic';
import type { InstructionInput, InstructionOut } from '@/features/catalog/types';
import { DeskInstructionForm } from '@/desk/screens/InstructionForm';
import { useWideLayout } from '@/navigation/useWideLayout';

type Initial = { form: InstructionForm; components: PickedComponent[] };

const EMPTY: Initial = { form: { title: '', content: '' }, components: [] };

function initialFrom(i: InstructionOut): Initial {
  return {
    form: { title: i.title, content: i.content },
    components: i.components.map((c) => ({ ...c })),
  };
}

function InstructionFormBody({ id, initial }: { id: number | null; initial: Initial }) {
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const { colors } = useAppTheme();
  const invalidate = useInvalidateCatalog();
  const [form, setForm] = useState(initial.form);
  const [components, setComponents] = useState(initial.components);
  const [errors, setErrors] = useState<FieldErrors<'title' | 'content' | 'components'>>({});
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);

  const save = useMutation({
    mutationFn: async () => {
      const body: InstructionInput = {
        title: form.title.trim(),
        content: form.content,
        components: components.map((c) => ({ component_id: c.component_id, quantity: c.quantity })),
      };
      const saved = id
        ? await api<InstructionOut>(`/api/instructions/${id}`, { method: 'PATCH', json: body })
        : await api<InstructionOut>('/api/instructions', { method: 'POST', json: body });
      const failed = await uploadDrafts(photos, 'instruction', saved.id);
      return { saved, failed };
    },
    onSuccess: async ({ saved, failed }) => {
      setPhotos([]);
      await invalidate({ type: 'instruction', id: saved.id });
      toast.show(failed ? `${t('Zapisano, ale nie wysłano zdjęć')}: ${failed}` : t('Zapisano.'));
      if (id && router.canGoBack()) router.back();
      else router.replace(`/instruction/${saved.id}`);
    },
  });

  function submit() {
    const found = validateInstruction(form, components);
    setErrors(found);
    if (!Object.values(found).some(Boolean)) save.mutate();
  }

  const invalid = Object.values(errors).some(Boolean);
  return (
    <>
      <Field
        label="Tytuł"
        value={form.title}
        error={errors.title}
        maxLength={255}
        onChangeText={(text) => {
          setForm((prev) => ({ ...prev, title: text }));
          setErrors((prev) => ({ ...prev, title: undefined }));
        }}
      />
      <Field
        label="Treść Markdown"
        value={form.content}
        error={errors.content}
        multiline
        placeholder="## Kroki"
        style={styles.content}
        onChangeText={(text) => {
          setForm((prev) => ({ ...prev, content: text }));
          setErrors((prev) => ({ ...prev, content: undefined }));
        }}
      />

      <AppText variant="h2">Podgląd Markdown</AppText>
      <Card>
        {form.content.trim() ? (
          <MarkdownView source={form.content} />
        ) : (
          <AppText variant="p">Podgląd treści pojawi się tutaj.</AppText>
        )}
      </Card>

      <AppText variant="h2">Potrzebne komponenty</AppText>
      {errors.components ? (
        <AppText raw color={colors.red}>
          {errors.components}
        </AppText>
      ) : null}
      <ComponentPicker
        value={components}
        onAdd={(item) => setComponents((prev) => addPicked(prev, item))}
        onRemove={(cid) => setComponents((prev) => prev.filter((c) => c.component_id !== cid))}
      />

      <AppText variant="h2">Zdjęcia</AppText>
      <PhotoDrafts value={photos} onChange={setPhotos} />

      <SubmitBar
        label={id ? 'Zapisz zmiany' : 'Dodaj wpis'}
        onPress={submit}
        loading={save.isPending}
        error={invalid ? t('Popraw zaznaczone pola.') : save.isError ? describeError(save.error) : null}
      />
    </>
  );
}

function PhoneInstructionEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = routeId(params.id);
  const { settings } = useSettings();
  const instruction = useInstruction(id);
  const title = id ? 'Edytuj instrukcję' : 'Nowa instrukcja';

  if (settings.offline) return <OfflineScreen title={title} />;
  const data = instruction.data;
  return (
    <Screen>
      <Heading title={title} />
      {id === null ? <InstructionFormBody id={null} initial={EMPTY} /> : null}
      {id !== null && instruction.isPending ? <Loading /> : null}
      {id !== null && instruction.isError ? (
        <ErrorCard error={instruction.error} onRetry={() => instruction.refetch()} />
      ) : null}
      {id !== null && data && !sameUser(data.author.username, settings.username) ? (
        <Card notice>
          <AppText>Tylko autor może edytować tę instrukcję.</AppText>
        </Card>
      ) : null}
      {id !== null && data && sameUser(data.author.username, settings.username) ? (
        <InstructionFormBody key={data.id} id={id} initial={initialFrom(data)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { minHeight: 180 },
});

export default function InstructionEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskInstructionForm id={routeId(params.id)} /> : <PhoneInstructionEditScreen />;
}
