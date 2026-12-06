/**
 * Dodawanie i edycja wpisu w katalogu na PC: komponent (oznaczenie, nazwa, producent, kategoria,
 * opis, dokumentacja) albo urządzenie (do tego nazwy handlowe, EAN, części w środku), ze zdjęciem.
 */
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useComponent, useComponentSearch, useDevice, useInvalidateCatalog } from '@/features/catalog/api';
import {
  componentForm,
  componentInput,
  deviceForm,
  deviceInput,
  diffComponents,
  diffStrings,
  eanError,
  EMPTY_COMPONENT_FORM,
  EMPTY_DEVICE_FORM,
  tradeNameError,
  validateComponent,
  validateDevice,
  type ComponentForm,
  type DeviceForm,
  type PickedComponent,
} from '@/features/catalog/logic';
import type { ComponentDetail, DeviceDetail } from '@/features/catalog/types';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { Btn, Crumbs, Empty, Field, Icon, Input, PageHead, Stepper, Txt } from '../ui/kit';
import { PhotoDrop, usePhotoDrafts } from '../ui/PhotoDrop';

function FormFrame({ title, crumbs, main, side }: { title: string; crumbs: { label: string; href?: '/catalog' }[]; main: ReactNode; side: ReactNode }) {
  const c = useDesk();
  return (
    <DeskPage>
      <Crumbs items={crumbs} />
      <PageHead title={title} />
      <View style={st.form}>
        <View style={[st.main, { borderColor: c.line, backgroundColor: c.panel }]}>{main}</View>
        <View style={st.side}>{side}</View>
      </View>
    </DeskPage>
  );
}

function TextField({ label, value, onChange, error, multiline, placeholder, mono }: { label: string; value: string; onChange: (v: string) => void; error?: string; multiline?: boolean; placeholder?: string; mono?: boolean }) {
  const c = useDesk();
  return (
    <Field label={label} style={{ flex: 1 }}>
      <Input value={value} onChangeText={onChange} multiline={multiline} placeholder={placeholder} autoCapitalize="none" style={mono ? { fontSize: 20, color: c.accent } : undefined} />
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
    </Field>
  );
}

function NoUser() {
  return (
    <DeskPage>
      <View style={{ gap: 12, alignItems: 'flex-start' }}>
        <Empty text="Brak użytkownika." />
        <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
      </View>
    </DeskPage>
  );
}

// ---------- komponent ----------

export function DeskComponentForm({ id }: { id?: number }) {
  const q = useComponent(id ?? null);
  const { settings } = useSettings();
  if (!settings.username) return <NoUser />;
  if (id != null && !q.data) return <DeskPage><Empty text={q.error ? describeError(q.error) : '…'} /></DeskPage>;
  return <ComponentFormBody key={id ?? 'new'} existing={q.data ?? null} />;
}

function ComponentFormBody({ existing }: { existing: ComponentDetail | null }) {
  const c = useDesk();
  const api = useApi();
  const router = useRouter();
  const invalidate = useInvalidateCatalog();
  const drafts = usePhotoDrafts();
  const [form, setForm] = useState<ComponentForm>(existing ? componentForm(existing) : EMPTY_COMPONENT_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof ComponentForm, string>>>({});
  const set = (k: keyof ComponentForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: async () => {
      const body = componentInput(form);
      const saved = existing
        ? await api<ComponentDetail>(`/api/components/${existing.id}`, { method: 'PATCH', json: body })
        : await api<ComponentDetail>('/api/components', { method: 'POST', json: body });
      await drafts.uploadPhotos('component', saved.id);
      return saved;
    },
    onSuccess: async (saved) => {
      await invalidate({ type: 'component', id: saved.id });
      router.replace(`/component/${saved.id}`);
    },
  });
  const submit = () => {
    const found = validateComponent(form);
    setErrors(found);
    if (!Object.values(found).some(Boolean)) save.mutate();
  };
  return (
    <FormFrame
      title={existing ? 'Edytuj komponent' : 'Dodaj komponent'}
      crumbs={[{ label: 'Katalog', href: '/catalog' }, { label: 'Komponenty' }, { label: existing ? 'Edycja' : 'Nowy wpis' }]}
      main={
        <>
          <View style={st.two}>
            <TextField label="Oznaczenie" value={form.part_number} onChange={set('part_number')} error={errors.part_number} placeholder="np. NE555" mono />
            <TextField label="Producent" value={form.manufacturer} onChange={set('manufacturer')} error={errors.manufacturer} placeholder="np. Texas Instruments" />
          </View>
          <TextField label="Nazwa" value={form.name} onChange={set('name')} error={errors.name} placeholder="np. Timer 555" />
          <TextField label="Kategoria" value={form.category} onChange={set('category')} error={errors.category} placeholder="np. układ scalony" />
          <TextField label="Opis" value={form.description} onChange={set('description')} error={errors.description} multiline placeholder="do czego służy, w czym występuje" />
        </>
      }
      side={
        <>
          <TextField label="Dokumentacja producenta" value={form.manufacturer_doc_url} onChange={set('manufacturer_doc_url')} error={errors.manufacturer_doc_url} placeholder="https://…" />
          <TextField label="AllDatasheet" value={form.alldatasheet_url} onChange={set('alldatasheet_url')} error={errors.alldatasheet_url} placeholder="https://www.alldatasheet.com/…" />
          <Field label="Zdjęcie">
            <PhotoDrop drafts={drafts} multiple={false} />
          </Field>
          {save.error ? <Txt size={15} color={c.alert}>{describeError(save.error)}</Txt> : null}
          <View style={st.two}>
            <Btn ghost label="Anuluj" href={existing ? `/component/${existing.id}` : '/catalog'} style={{ flex: 1 }} />
            <Btn icon="check" label="Zapisz" onPress={submit} busy={save.isPending} style={{ flex: 1 }} />
          </View>
        </>
      }
    />
  );
}

// ---------- urządzenie ----------

export function DeskDeviceForm({ id }: { id?: number }) {
  const q = useDevice(id ?? null);
  const { settings } = useSettings();
  if (!settings.username) return <NoUser />;
  if (id != null && !q.data) return <DeskPage><Empty text={q.error ? describeError(q.error) : '…'} /></DeskPage>;
  return <DeviceFormBody key={id ?? 'new'} existing={q.data ?? null} />;
}

function StringList({ label, values, onChange, check, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; check: (v: string, existing: string[]) => string | null; placeholder: string }) {
  const c = useDesk();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const v = text.trim();
    const e = check(v, values);
    setError(e);
    if (e || !v) return;
    onChange([...values, v]);
    setText('');
  };
  return (
    <Field label={label} style={{ flex: 1 }}>
      {values.length ? (
        <View style={st.chips}>
          {values.map((v) => (
            <Pressable key={v} onPress={() => onChange(values.filter((x) => x !== v))} style={[st.chip, { borderColor: c.contentLine, backgroundColor: c.contentSoft }]}>
              <Txt size={14}>{v}</Txt>
              <Icon name="close" size={14} color={c.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={st.row}>
        <Input value={text} onChangeText={setText} onSubmitEditing={add} placeholder={placeholder} style={{ flex: 1 }} />
        <Btn ghost icon="plus" label="Dodaj" onPress={add} />
      </View>
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
    </Field>
  );
}

function PartsEditor({ parts, onChange }: { parts: PickedComponent[]; onChange: (p: PickedComponent[]) => void }) {
  const c = useDesk();
  const [q, setQ] = useState('');
  const hits = useComponentSearch(q, 8);
  return (
    <Field label="Co jest w środku">
      {parts.length ? (
        <View style={[st.parts, { borderColor: c.line }]}>
          {parts.map((p, i) => (
            <View key={p.component_id} style={[st.part, { borderTopColor: c.line, borderTopWidth: i ? 1 : 0, backgroundColor: c.bg }]}>
              <Txt bold size={17} color={c.accent} style={{ width: 200 }}>{p.part_number}</Txt>
              <Txt size={15} color={c.muted} style={{ flex: 1 }}>{p.name}</Txt>
              <Stepper value={p.quantity} onChange={(v) => onChange(parts.map((x) => (x.component_id === p.component_id ? { ...x, quantity: v } : x)))} />
              <Btn ghost label="usuń" onPress={() => onChange(parts.filter((x) => x.component_id !== p.component_id))} />
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ zIndex: 10 }}>
        <Input value={q} onChangeText={setQ} placeholder="dodaj komponent z katalogu: oznaczenie albo nazwa" />
        {q.trim().length >= 2 && hits.data?.items.length ? (
          <View style={[st.hits, { borderColor: c.contentLine, backgroundColor: c.bg }]}>
            {hits.data.items.map((h) => (
              <Pressable
                key={h.id}
                onPress={() => {
                  if (!parts.some((p) => p.component_id === h.id)) onChange([...parts, { component_id: h.id, part_number: h.part_number, name: h.name, quantity: 1 }]);
                  setQ('');
                }}
                style={({ hovered }: { hovered?: boolean }) => [st.hit, hovered && { backgroundColor: c.contentSoft }]}>
                <Txt bold size={15} color={c.accent}>{h.part_number}</Txt>
                <Txt size={15} color={c.muted}>{h.name}</Txt>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Field>
  );
}

function DeviceFormBody({ existing }: { existing: DeviceDetail | null }) {
  const c = useDesk();
  const api = useApi();
  const router = useRouter();
  const invalidate = useInvalidateCatalog();
  const drafts = usePhotoDrafts();
  const initialNames = existing?.trade_names.map((n) => n.trade_name) ?? [];
  const initialEans = existing?.eans.map((e) => e.ean) ?? [];
  const initialParts: PickedComponent[] = existing?.components.map((x) => ({ component_id: x.id, part_number: x.part_number, name: x.name, quantity: x.quantity })) ?? [];
  const [form, setForm] = useState<DeviceForm>(existing ? deviceForm(existing) : EMPTY_DEVICE_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof DeviceForm, string>>>({});
  const [names, setNames] = useState(initialNames);
  const [eans, setEans] = useState(initialEans);
  const [parts, setParts] = useState(initialParts);
  const set = (k: keyof DeviceForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: async () => {
      const body = deviceInput(form);
      const saved = existing
        ? await api<DeviceDetail>(`/api/devices/${existing.id}`, { method: 'PATCH', json: body })
        : await api<DeviceDetail>('/api/devices', { method: 'POST', json: body });
      const base = `/api/devices/${saved.id}`;
      const n = diffStrings(initialNames, names);
      const e = diffStrings(initialEans, eans);
      const p = diffComponents(initialParts, parts);
      const calls: (() => Promise<unknown>)[] = [
        ...n.remove.map((x) => () => api(`${base}/trade-names`, { method: 'DELETE', query: { trade_name: x } })),
        ...e.remove.map((x) => () => api(`${base}/eans`, { method: 'DELETE', query: { ean: x } })),
        ...p.remove.map((x) => () => api(`${base}/components`, { method: 'DELETE', query: { component_id: x } })),
        ...n.add.map((x) => () => api(`${base}/trade-names`, { method: 'POST', json: { trade_name: x } })),
        ...e.add.map((x) => () => api(`${base}/eans`, { method: 'POST', json: { ean: x } })),
        ...p.add.map((x) => () => api(`${base}/components`, { method: 'POST', json: x })),
      ];
      for (const call of calls) await call();
      await drafts.uploadPhotos('device', saved.id);
      return saved;
    },
    onSuccess: async (saved) => {
      await invalidate({ type: 'device', id: saved.id });
      router.replace(`/device/${saved.id}`);
    },
  });
  const submit = () => {
    const found = validateDevice(form);
    setErrors(found);
    if (!Object.values(found).some(Boolean)) save.mutate();
  };
  return (
    <FormFrame
      title={existing ? 'Edytuj urządzenie' : 'Dodaj urządzenie'}
      crumbs={[{ label: 'Katalog', href: '/catalog' }, { label: 'Urządzenia' }, { label: existing ? 'Edycja' : 'Nowy wpis' }]}
      main={
        <>
          <View style={st.two}>
            <TextField label="Producent" value={form.manufacturer} onChange={set('manufacturer')} error={errors.manufacturer} placeholder="np. TP-Link" />
            <TextField label="Model" value={form.model} onChange={set('model')} error={errors.model} placeholder="np. TL-WR841N v9" />
          </View>
          <TextField label="Kategoria" value={form.category} onChange={set('category')} error={errors.category} placeholder="np. router" />
          <TextField label="Opis" value={form.description} onChange={set('description')} error={errors.description} multiline placeholder="do czego służy, co ma w środku" />
          <View style={st.two}>
            <StringList label="Nazwy handlowe" values={names} onChange={setNames} check={(v, ex) => tradeNameError(v, ex)} placeholder="np. 300Mbps Wireless N Router" />
            <StringList label="Kody EAN" values={eans} onChange={setEans} check={(v, ex) => eanError(v, ex)} placeholder="13 cyfr" />
          </View>
          <PartsEditor parts={parts} onChange={setParts} />
        </>
      }
      side={
        <>
          <TextField label="Dokumentacja producenta" value={form.manufacturer_doc_url} onChange={set('manufacturer_doc_url')} error={errors.manufacturer_doc_url} placeholder="https://…" />
          <Field label="Zdjęcie">
            <PhotoDrop drafts={drafts} multiple={false} />
          </Field>
          {save.error ? <Txt size={15} color={c.alert}>{describeError(save.error)}</Txt> : null}
          <View style={st.two}>
            <Btn ghost label="Anuluj" href={existing ? `/device/${existing.id}` : '/catalog'} style={{ flex: 1 }} />
            <Btn icon="check" label="Zapisz" onPress={submit} busy={save.isPending} style={{ flex: 1 }} />
          </View>
        </>
      }
    />
  );
}

const st = StyleSheet.create({
  form: { flexDirection: 'row', gap: 30, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0, padding: 28, gap: 22, borderWidth: 1 },
  side: { width: 440, gap: 22 },
  two: { flexDirection: 'row', gap: 16 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1 },
  parts: { borderWidth: 1 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 14 },
  hits: { position: 'absolute', top: '100%', left: 0, right: 0, borderWidth: 1, zIndex: 20 },
  hit: { flexDirection: 'row', gap: 14, paddingVertical: 9, paddingHorizontal: 12 },
});
