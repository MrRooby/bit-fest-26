/** Wybór przedmiotu z mojego zapasu albo z katalogu (urządzenia i komponenty), z wyszukiwaniem. */
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useCatalogSearch, type CatalogHit } from '@/features/market/api';
import type { CatalogKind } from '@/features/market/types';
import { useInventory } from '@/features/stock/api';

import { useDesk } from '../theme/useDesk';
import { Floating } from './Floating';
import { Icon, Input, Txt } from './kit';

export type PickedItem = { kind: CatalogKind; id: number; name: string };

export function ItemPicker({ value, onChange }: { value: PickedItem | null; onChange: (v: PickedItem | null) => void }) {
  const c = useDesk();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const close = useCallback(() => setOpen(false), []);
  const inv = useInventory();
  const devices = useCatalogSearch('device', q);
  const comps = useCatalogSearch('component', q);
  const mine = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (inv.data?.pages.flatMap((p) => p.items) ?? [])
      .map((it): PickedItem | null =>
        it.device
          ? { kind: 'device', id: it.device.id, name: `${it.device.manufacturer} ${it.device.model}` }
          : it.component
            ? { kind: 'component', id: it.component.id, name: `${it.component.part_number} · ${it.component.name}` }
            : null,
      )
      .filter((x): x is PickedItem => !!x && (!query || x.name.toLowerCase().includes(query)));
  }, [inv.data, q]);

  const choose = (x: PickedItem | CatalogHit) => {
    onChange({ kind: x.kind, id: x.id, name: x.name });
    setOpen(false);
    setQ('');
  };
  const group = (title: string, list: (PickedItem | CatalogHit)[]) =>
    list.length ? (
      <View key={title}>
        <Txt caps size={12} color={c.content} style={st.groupTitle}>{title}</Txt>
        {list.map((x) => (
          <Pressable key={`${title}-${x.kind}-${x.id}`} onPress={() => choose(x)} style={({ hovered }: { hovered?: boolean }) => [st.opt, hovered && { backgroundColor: c.contentSoft }]}>
            <Icon name={x.kind === 'device' ? 'device' : 'chip'} size={18} color={c.muted} />
            <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>{x.name}</Txt>
          </Pressable>
        ))}
      </View>
    ) : null;

  return (
    <View ref={anchor}>
      {value && !open ? (
        <Pressable onPress={() => setOpen(true)} style={[st.chosen, { borderColor: c.contentLine, backgroundColor: c.contentSoft }]}>
          <Icon name={value.kind === 'device' ? 'device' : 'chip'} size={22} color={c.content} />
          <Txt bold size={17} style={{ flex: 1 }}>{value.name}</Txt>
          <Txt size={14} color={c.muted}>zmień</Txt>
        </Pressable>
      ) : (
        <Input value={q} onChangeText={setQ} onFocus={() => setOpen(true)} placeholder="szukaj w zapasie albo w katalogu…" />
      )}
      <Floating anchor={anchor} open={open} onClose={close}>
        <View style={[st.list, { borderColor: c.contentLine, backgroundColor: c.bg }]}>
          <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
            {group('Mój zapas', mine)}
            {group('Urządzenia', devices.data ?? [])}
            {group('Komponenty', comps.data ?? [])}
            {!mine.length && !devices.data?.length && !comps.data?.length ? (
              <Txt size={14} color={c.muted} style={{ padding: 12 }}>Brak wyników.</Txt>
            ) : null}
          </ScrollView>
          <Pressable onPress={() => setOpen(false)} style={[st.opt, { borderTopWidth: 1, borderTopColor: c.line }]}>
            <Txt size={14} color={c.muted}>Zamknij</Txt>
          </Pressable>
        </View>
      </Floating>
    </View>
  );
}

const st = StyleSheet.create({
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1 },
  list: { borderWidth: 1 },
  groupTitle: { paddingTop: 10, paddingHorizontal: 12, paddingBottom: 4 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12 },
});
