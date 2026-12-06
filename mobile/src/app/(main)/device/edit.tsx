/**
 * Dodawanie i edycja urządzenia (`formPage()` z projektu, GUI.md ekran 7). `?id=` = edycja.
 * Nazwy handlowe, kody EAN i zawartość mają w backendzie osobne endpointy dodawania i usuwania,
 * więc po zapisie pól wysyłamy tylko różnice.
 */
import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import type { LocalPhoto } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';

import { useDevice, useInvalidateCatalog } from '@/features/catalog/api';
import { ComponentPicker } from '@/features/catalog/components/ComponentPicker';
import { SimilarEntries, SubmitBar } from '@/features/catalog/components/FormParts';
import { PhotoDrafts, uploadDrafts } from '@/features/catalog/components/PhotoDrafts';
import { ErrorCard, Loading, OfflineScreen } from '@/features/catalog/components/StateViews';
import {
  addPicked,
  deviceForm,
  deviceInput,
  diffComponents,
  diffStrings,
  eanError,
  EMPTY_DEVICE_FORM,
  routeId,
  tradeNameError,
  validateDevice,
  type DeviceForm,
  type FieldErrors,
  type PickedComponent,
} from '@/features/catalog/logic';
import type { DeviceDetail } from '@/features/catalog/types';
import { DeskDeviceForm } from '@/desk/screens/CatalogForm';
import { useWideLayout } from '@/navigation/useWideLayout';

const FIELDS: readonly { key: keyof DeviceForm; label: string; multiline?: boolean; url?: boolean }[] = [
  { key: 'manufacturer', label: 'Producent' },
  { key: 'model', label: 'Model' },
  { key: 'category', label: 'Kategoria' },
  { key: 'description', label: 'Opis', multiline: true },
  { key: 'manufacturer_doc_url', label: 'Link dokumentacji', url: true },
];

type Initial = { form: DeviceForm; tradeNames: string[]; eans: string[]; components: PickedComponent[] };

const EMPTY: Initial = { form: EMPTY_DEVICE_FORM, tradeNames: [], eans: [], components: [] };

function initialFrom(d: DeviceDetail): Initial {
  return {
    form: deviceForm(d),
    tradeNames: d.trade_names.map((n) => n.trade_name),
    eans: d.eans.map((e) => e.ean),
    components: d.components.map((c) => ({
      component_id: c.id,
      part_number: c.part_number,
      name: c.name,
      quantity: c.quantity,
    })),
  };
}

/** Lista napisów z polem dodawania (nazwy handlowe, EAN). */
function StringList({
  label,
  values,
  onChange,
  validate,
  numeric,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  validate: (value: string, existing: string[]) => string | null;
  numeric?: boolean;
}) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  function add() {
    const problem = validate(text, values);
    setError(problem);
    if (problem) return;
    onChange([...values, text.trim()]);
    setText('');
  }
  return (
    <View>
      {values.map((v) => (
        <View key={v} style={[styles.line, { borderBottomColor: colors.line }]}>
          <AppText raw style={styles.flex}>
            {v}
          </AppText>
          <Pressable accessibilityRole="button" onPress={() => onChange(values.filter((x) => x !== v))} hitSlop={6}>
            <AppText bold color={colors.red} style={styles.small}>
              Usuń
            </AppText>
          </Pressable>
        </View>
      ))}
      <Field
        label={label}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        keyboardType={numeric ? 'number-pad' : undefined}
        maxLength={numeric ? 13 : 255}
        error={error}
        onSubmitEditing={add}
      />
      <Button label="Dodaj" variant="secondary" onPress={add} style={styles.add} />
    </View>
  );
}

function DeviceFormBody({ id, initial }: { id: number | null; initial: Initial }) {
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const invalidate = useInvalidateCatalog();
  const [form, setForm] = useState(initial.form);
  const [errors, setErrors] = useState<FieldErrors<keyof DeviceForm>>({});
  const [tradeNames, setTradeNames] = useState(initial.tradeNames);
  const [eans, setEans] = useState(initial.eans);
  const [components, setComponents] = useState(initial.components);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);

  const save = useMutation({
    mutationFn: async () => {
      const body = deviceInput(form);
      const saved = id
        ? await api<DeviceDetail>(`/api/devices/${id}`, { method: 'PATCH', json: body })
        : await api<DeviceDetail>('/api/devices', { method: 'POST', json: body });
      const base = `/api/devices/${saved.id}`;
      const names = diffStrings(initial.tradeNames, tradeNames);
      const codes = diffStrings(initial.eans, eans);
      const parts = diffComponents(initial.components, components);
      const calls: (() => Promise<unknown>)[] = [
        ...names.remove.map((n) => () => api(`${base}/trade-names`, { method: 'DELETE', query: { trade_name: n } })),
        ...codes.remove.map((e) => () => api(`${base}/eans`, { method: 'DELETE', query: { ean: e } })),
        ...parts.remove.map((c) => () => api(`${base}/components`, { method: 'DELETE', query: { component_id: c } })),
        ...names.add.map((n) => () => api(`${base}/trade-names`, { method: 'POST', json: { trade_name: n } })),
        ...codes.add.map((e) => () => api(`${base}/eans`, { method: 'POST', json: { ean: e } })),
        ...parts.add.map((c) => () => api(`${base}/components`, { method: 'POST', json: c })),
      ];
      // Po kolei: każda zmiana zwraca pełne urządzenie, kolejność usuń → dodaj.
      let firstError: unknown = null;
      for (const call of calls) {
        try {
          await call();
        } catch (error) {
          firstError ??= error;
        }
      }
      const failedPhotos = await uploadDrafts(photos, 'device', saved.id);
      return { saved, firstError, failedPhotos };
    },
    onSuccess: async ({ saved, firstError, failedPhotos }) => {
      setPhotos([]);
      await invalidate({ type: 'device', id: saved.id });
      if (firstError) toast.show(`${t('Zapisano, ale część zmian się nie udała')}: ${describeError(firstError)}`);
      else if (failedPhotos) toast.show(`${t('Zapisano, ale nie wysłano zdjęć')}: ${failedPhotos}`);
      else toast.show(t('Zapisano.'));
      if (id && router.canGoBack()) router.back();
      else router.replace(`/device/${saved.id}`);
    },
  });

  function submit() {
    const found = validateDevice(form);
    setErrors(found);
    if (!Object.values(found).some(Boolean)) save.mutate();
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

      <AppText variant="h2">Nazwy handlowe</AppText>
      <StringList label="Nowa nazwa handlowa" values={tradeNames} onChange={setTradeNames} validate={tradeNameError} />

      <AppText variant="h2">Kody EAN</AppText>
      <StringList label="Nowy kod EAN" values={eans} onChange={setEans} validate={eanError} numeric />

      <AppText variant="h2">Co jest w środku</AppText>
      <ComponentPicker
        value={components}
        onAdd={(item) => setComponents((prev) => addPicked(prev, item))}
        onRemove={(cid) => setComponents((prev) => prev.filter((c) => c.component_id !== cid))}
      />

      <AppText variant="h2">Zdjęcia</AppText>
      <PhotoDrafts value={photos} onChange={setPhotos} />

      <AppText variant="h2">Podobne istniejące wpisy</AppText>
      <SimilarEntries type="device" query={`${form.manufacturer} ${form.model}`} excludeId={id} />

      <SubmitBar
        label={id ? 'Zapisz zmiany' : 'Dodaj wpis'}
        onPress={submit}
        loading={save.isPending}
        error={invalid ? t('Popraw zaznaczone pola.') : save.isError ? describeError(save.error) : null}
      />
    </>
  );
}

function PhoneDeviceEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = routeId(params.id);
  const { settings } = useSettings();
  const device = useDevice(id);
  const title = id ? 'Edytuj urządzenie' : 'Dodaj urządzenie';

  if (settings.offline) return <OfflineScreen title={title} />;
  return (
    <Screen>
      <Heading title={title} />
      {id === null ? <DeviceFormBody id={null} initial={EMPTY} /> : null}
      {id !== null && device.isPending ? <Loading /> : null}
      {id !== null && device.isError ? <ErrorCard error={device.error} onRetry={() => device.refetch()} /> : null}
      {id !== null && device.data ? (
        <DeviceFormBody key={device.data.id} id={id} initial={initialFrom(device.data)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  flex: { flex: 1, fontSize: 11 },
  small: { fontSize: 11 },
  add: { marginTop: 10 },
});

export default function DeviceEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskDeviceForm id={params.id ? Number(params.id) : undefined} /> : <PhoneDeviceEditScreen />;
}
