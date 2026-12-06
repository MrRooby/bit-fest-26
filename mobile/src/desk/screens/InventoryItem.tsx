/** Okno pozycji zapasu na PC: ilość, widoczność, wystawienie, usterki egzemplarza, części albo instrukcje i wycena. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useInstructionsForComponent, usePrices } from '@/features/catalog/api';
import { useAddFault, useDeleteFault, useDeleteItem, useDeviceDetail, useInventoryItem, useUpdateItem } from '@/features/stock/api';
import type { InventoryItem } from '@/features/stock/types';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { CraftGrid } from '../ui/craft';
import { formatPrice } from '../ui/format';
import { Btn, Crumbs, Empty, Field, Icon, Input, QueryGate, Seg, SectionTitle, Stepper, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { Select } from '../ui/Select';
import { detailStyles as st } from './Device';
import { itemName, Mini, sellHref } from './Inventory';

function Faults({ item }: { item: InventoryItem }) {
  const c = useDesk();
  const router = useRouter();
  const device = useDeviceDetail(item.device?.id);
  const add = useAddFault(item.id);
  const del = useDeleteFault();
  const [text, setText] = useState('');
  const [comp, setComp] = useState('');
  const parts = device.data?.components ?? [];
  const pn = (id: number | null) => parts.find((p) => p.id === id)?.part_number;
  const submit = () => {
    const description = text.trim();
    if (!description) return;
    add.mutate({ description, component_id: comp ? Number(comp) : null }, { onSuccess: () => { setText(''); setComp(''); } });
  };

  return (
    <>
      <SectionTitle title="Usterki egzemplarza" right={<Txt size={13} color={c.muted}>{item.faults.length}</Txt>} />
      {item.faults.length ? (
        <View style={{ gap: 6, marginBottom: 12 }}>
          {item.faults.map((f) => (
            <View key={f.id} style={[own.fault, { borderColor: c.alertLine, backgroundColor: c.alertSoft }]}>
              <Icon name="close" size={18} color={c.alert} />
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
                <Txt size={16}>{f.description}</Txt>
                {f.component_id != null ? (
                  <Pressable onPress={() => router.push(`/component/${f.component_id}`)}>
                    <Txt size={15} color={c.accent}>{pn(f.component_id) ?? 'komponent'}</Txt>
                  </Pressable>
                ) : null}
              </View>
              <Mini label="usuń" disabled={del.isPending && del.variables === f.id} onPress={() => del.mutate(f.id)} />
            </View>
          ))}
        </View>
      ) : (
        <View style={{ marginBottom: 12 }}>
          <Empty text="Brak usterek." />
        </View>
      )}
      <View style={own.form}>
        <Input value={text} onChangeText={setText} onSubmitEditing={submit} placeholder="np. uszkodzone GPU, nie łapie Wi-Fi 5 GHz…" style={{ flex: 1 }} />
        {parts.length ? (
          <Select
            value={comp}
            onChange={setComp}
            style={{ width: 300 }}
            options={[{ value: '', label: 'komponent (opcjonalnie)' }, ...parts.map((p) => ({ value: String(p.id), label: p.part_number }))]}
          />
        ) : null}
        <Btn icon="plus" label="Dodaj usterkę" onPress={submit} busy={add.isPending} disabled={!text.trim()} />
      </View>
      {add.error ? <Txt size={14} color={c.alert} style={{ marginTop: 8 }}>{add.error.message}</Txt> : null}
    </>
  );
}

function Inside({ item }: { item: InventoryItem }) {
  const c = useDesk();
  const router = useRouter();
  const device = useDeviceDetail(item.device?.id);
  const parts = device.data?.components ?? [];
  return (
    <>
      <SectionTitle title="Co jest w środku" style={{ marginTop: 30 }} />
      <QueryGate loading={device.isLoading} error={device.error}>
        {parts.length ? (
          <View>
            {parts.map((p, i) => (
              <Pressable
                key={p.id}
                onPress={() => router.push(`/component/${p.id}`)}
                style={({ hovered }: { hovered?: boolean }) => [st.part, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: hovered ? c.panel2 : c.panel, borderTopWidth: i ? 0 : 1 }]}>
                <Txt bold size={17} color={c.accent} style={{ width: 220 }}>{p.part_number}</Txt>
                <Txt size={15} style={{ flex: 1 }}>{p.name}</Txt>
                <Txt bold size={16} color={c.accent}>{`${p.quantity * item.quantity}×`}</Txt>
                <Icon name="right" size={18} color={c.dim} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Empty text="Brak części." />
        )}
      </QueryGate>
    </>
  );
}

function UsefulFor({ componentId }: { componentId: number }) {
  const instrs = useInstructionsForComponent(componentId);
  const ids = (instrs.data?.items ?? []).map((i) => i.id);
  return (
    <>
      <SectionTitle title="Do czego się przyda" />
      <QueryGate loading={instrs.isLoading} error={instrs.error}>
        {ids.length ? <CraftGrid ids={ids} /> : <Empty text="Brak instrukcji." />}
      </QueryGate>
    </>
  );
}

function Valuation({ item }: { item: InventoryItem }) {
  const c = useDesk();
  const prices = usePrices(item.device ? 'device' : 'component', item.device?.id ?? item.component?.id ?? null);
  const med = prices.data?.medians.all;
  const has = med?.median_price != null;
  return (
    <>
      <SectionTitle title="Wycena" />
      <View style={[own.value, { borderColor: c.line, backgroundColor: c.panel }]}>
        {has ? <Txt bold size={34} color={c.good}>{formatPrice(med!.median_price!)}</Txt> : <Txt bold size={22} color={c.muted}>brak wyceny</Txt>}
        <Txt size={15} color={c.muted}>{`${has ? `mediana z ${med!.sales_count} sprzedaży` : 'brak sprzedaży'} · za sztukę`}</Txt>
      </View>
    </>
  );
}

function Remove({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const del = useDeleteItem();
  const [ask, setAsk] = useState(false);
  if (!ask) return <Btn ghost icon="trash" label="Usuń z zapasu" onPress={() => setAsk(true)} style={{ alignSelf: 'flex-start' }} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <Txt size={15}>Usunąć pozycję z zapasu?</Txt>
      <Btn icon="trash" label="Usuń" busy={del.isPending} onPress={() => del.mutate(id, { onSuccess: () => router.replace('/stock') })} />
      <Btn ghost label="Anuluj" onPress={() => setAsk(false)} />
      {del.error ? <Txt size={14} color={c.alert}>{del.error.message}</Txt> : null}
    </View>
  );
}

export function DeskInventoryItem({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const q = useInventoryItem(id);
  const update = useUpdateItem();
  const it = q.data;
  const isDev = !!it?.device;
  const kind = isDev ? 'urządzenie' : 'komponent';

  return (
    <DeskPage>
      <QueryGate loading={q.isLoading} error={q.error}>
        {it ? (
          <>
            <Crumbs items={[{ label: 'Inventory', href: '/stock' }, { label: kind }, { label: itemName(it) }]} />
            <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
              {it.device ? (
                <Photo type="device" id={it.device.id} icon="device" iconSize={110} credit style={[st.photo, { borderRightColor: c.line }]} />
              ) : (
                <View style={[st.photo, { borderRightColor: c.line, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16 }]}>
                  <Icon name="chip" size={190} color={c.content} />
                  <Txt bold size={30} color={c.accent} style={{ letterSpacing: 2 }}>{it.component?.part_number}</Txt>
                </View>
              )}
              <View style={st.info}>
                <Txt caps size={14} color={c.content}>{`mój zapas · ${kind}`}</Txt>
                {isDev ? (
                  <Txt bold size={40} style={{ lineHeight: 46 }}>{itemName(it)}</Txt>
                ) : (
                  <>
                    <Txt bold size={40} color={c.accent} style={{ lineHeight: 46, letterSpacing: 1.5 }}>{it.component?.part_number}</Txt>
                    <Txt size={20}>{it.component?.name}</Txt>
                  </>
                )}
                <Pressable
                  onPress={() => router.push(isDev ? `/device/${it.device!.id}` : `/component/${it.component!.id}`)}
                  style={({ hovered }: { hovered?: boolean }) => [own.link, { borderColor: hovered ? c.content : c.contentLine, backgroundColor: c.contentSoft }]}>
                  <Icon name={isDev ? 'device' : 'chip'} size={26} color={c.content} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt caps size={12} color={c.muted}>w katalogu</Txt>
                    <Txt bold size={18}>{isDev ? itemName(it) : `${it.component?.part_number} · ${it.component?.name}`}</Txt>
                  </View>
                  <Icon name="arrow" size={20} color={c.muted} />
                </Pressable>
                <View style={own.ctl}>
                  <Field label="Ilość">
                    <Stepper value={it.quantity} onChange={(quantity) => update.mutate({ id: it.id, patch: { quantity } })} />
                  </Field>
                  <Field label="Widoczność">
                    <Seg<'pub' | 'priv'>
                      value={it.is_public ? 'pub' : 'priv'}
                      onChange={(k) => update.mutate({ id: it.id, patch: { is_public: k === 'pub' } })}
                      options={[
                        { key: 'pub', icon: 'eye', label: 'publiczne' },
                        { key: 'priv', label: 'prywatne' },
                      ]}
                    />
                  </Field>
                </View>
                {update.error ? <Txt size={14} color={c.alert}>{update.error.message}</Txt> : null}
                <View style={own.actions}>
                  <Btn icon="tag" label="Wystaw ogłoszenie" href={sellHref(it)} style={{ flex: 1 }} />
                  <Btn ghost icon="crafting" label="Co z tego zrobię" href="/crafting" style={{ flex: 1 }} />
                </View>
                <Remove id={it.id} />
              </View>
            </View>
            <View style={st.cols}>
              <View style={{ flex: 1, minWidth: 0 }}>
                {it.device ? (
                  <>
                    <Faults item={it} />
                    <Inside item={it} />
                  </>
                ) : it.component ? (
                  <UsefulFor componentId={it.component.id} />
                ) : null}
              </View>
              <View style={st.side}>
                <Valuation item={it} />
              </View>
            </View>
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

const own = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1 },
  ctl: { flexDirection: 'row', gap: 28, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: 10 },
  fault: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1 },
  form: { flexDirection: 'row', gap: 8, alignItems: 'stretch', zIndex: 10 },
  value: { gap: 4, paddingVertical: 16, paddingHorizontal: 18, borderWidth: 1 },
});
