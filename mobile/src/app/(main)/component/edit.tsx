/**
 * Dodawanie i edycja komponentu (`formPage()` z projektu, GUI.md ekran 6). `?id=` = edycja.
 * Każdy może poprawiać każdy wpis (wiki). Zdjęcia idą do `/api/images` po zapisie.
 */
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import type { LocalPhoto } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';

import { useComponent, useInvalidateCatalog } from '@/features/catalog/api';
import { SimilarEntries, SubmitBar } from '@/features/catalog/components/FormParts';
import { PhotoDrafts, uploadDrafts } from '@/features/catalog/components/PhotoDrafts';
import { ErrorCard, Loading, OfflineScreen } from '@/features/catalog/components/StateViews';
import {
  componentForm,
  componentInput,
  EMPTY_COMPONENT_FORM,
  routeId,
  validateComponent,
  type ComponentForm,
  type FieldErrors,
} from '@/features/catalog/logic';
import type { ComponentDetail } from '@/features/catalog/types';
import { DeskComponentForm } from '@/desk/screens/CatalogForm';
import { useWideLayout } from '@/navigation/useWideLayout';

const FIELDS: readonly { key: keyof ComponentForm; label: string; multiline?: boolean; url?: boolean }[] = [
  { key: 'name', label: 'Nazwa' },
  { key: 'part_number', label: 'Oznaczenie' },
  { key: 'manufacturer', label: 'Producent' },
  { key: 'category', label: 'Kategoria' },
  { key: 'description', label: 'Opis', multiline: true },
  { key: 'manufacturer_doc_url', label: 'Link dokumentacji producenta', url: true },
  { key: 'alldatasheet_url', label: 'Link AllDatasheet', url: true },
];

function ComponentFormBody({ id, initial }: { id: number | null; initial: ComponentForm }) {
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const invalidate = useInvalidateCatalog();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors<keyof ComponentForm>>({});
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);

  const save = useMutation({
    mutationFn: async () => {
      const body = componentInput(form);
      const saved = id
        ? await api<ComponentDetail>(`/api/components/${id}`, { method: 'PATCH', json: body })
        : await api<ComponentDetail>('/api/components', { method: 'POST', json: body });
      const failed = await uploadDrafts(photos, 'component', saved.id);
      return { saved, failed };
    },
    onSuccess: async ({ saved, failed }) => {
      setPhotos([]);
      await invalidate({ type: 'component', id: saved.id });
      toast.show(failed ? `${t('Zapisano, ale nie wysłano zdjęć')}: ${failed}` : t('Zapisano.'));
      if (id && router.canGoBack()) router.back();
      else router.replace(`/component/${saved.id}`);
    },
  });

  function submit() {
    const found = validateComponent(form);
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  const invalid = Object.values(errors).some(Boolean);
  return (
    <>
      {FIELDS.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          value={form[f.key]}
          multiline={f.multiline}
          error={errors[f.key]}
          autoCapitalize={f.url ? 'none' : undefined}
          autoCorrect={f.url ? false : undefined}
          keyboardType={f.url ? 'url' : undefined}
          placeholder={f.url ? 'https://…' : undefined}
          onChangeText={(text) => {
            setForm((prev) => ({ ...prev, [f.key]: text }));
            setErrors((prev) => ({ ...prev, [f.key]: undefined }));
          }}
        />
      ))}

      <AppText variant="h2">Zdjęcia</AppText>
      <PhotoDrafts value={photos} onChange={setPhotos} />

      <AppText variant="h2">Podobne istniejące wpisy</AppText>
      <SimilarEntries type="component" query={form.part_number || form.name} excludeId={id} />

      <SubmitBar
        label={id ? 'Zapisz zmiany' : 'Dodaj wpis'}
        onPress={submit}
        loading={save.isPending}
        error={invalid ? t('Popraw zaznaczone pola.') : save.isError ? describeError(save.error) : null}
      />
    </>
  );
}

function PhoneComponentEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = routeId(params.id);
  const { settings } = useSettings();
  const component = useComponent(id);
  const title = id ? 'Edytuj komponent' : 'Dodaj komponent';

  if (settings.offline) return <OfflineScreen title={title} />;
  return (
    <Screen>
      <Heading title={title} />
      {id === null ? <ComponentFormBody id={null} initial={EMPTY_COMPONENT_FORM} /> : null}
      {id !== null && component.isPending ? <Loading /> : null}
      {id !== null && component.isError ? (
        <ErrorCard error={component.error} onRetry={() => component.refetch()} />
      ) : null}
      {id !== null && component.data ? (
        <ComponentFormBody key={component.data.id} id={id} initial={componentForm(component.data)} />
      ) : null}
    </Screen>
  );
}

export default function ComponentEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskComponentForm id={params.id ? Number(params.id) : undefined} /> : <PhoneComponentEditScreen />;
}
