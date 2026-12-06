/** Karta instrukcji jak w atrapie: tytuł, autor, części (mam / brakuje) i pasek postępu z mojego zapasu. */
import { useQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi } from '@/api/useApi';
import { useInstruction } from '@/features/catalog/api';
import type { DeviceDetail } from '@/features/catalog/types';
import { useInventory } from '@/features/stock/api';

import { useDesk } from '../theme/useDesk';
import { Icon, Meter, Txt } from './kit';

/**
 * Ile sztuk każdego komponentu mam w zapasie: luzem oraz w urządzeniach (ilość urządzeń × ilość
 * części w urządzeniu) — tak samo liczy backend (`inventory/stock.py`, `/missing`, `/buildable`).
 */
export function useOwnedComponents(): Map<number, number> {
  const inv = useInventory();
  const api = useApi();
  const items = useMemo(() => inv.data?.pages.flatMap((p) => p.items) ?? [], [inv.data]);
  const deviceIds = useMemo(() => [...new Set(items.filter((it) => it.device).map((it) => it.device!.id))], [items]);
  const devices = useQueries({
    queries: deviceIds.map((id) => ({
      queryKey: ['desk', 'deviceParts', id],
      queryFn: () => api<DeviceDetail>(`/api/devices/${id}`),
      staleTime: 5 * 60_000,
    })),
  });
  const parts = devices.map((d) => d.data);
  const partsKey = devices.map((d) => `${d.dataUpdatedAt}`).join(',');
  return useMemo(() => {
    const m = new Map<number, number>();
    const add = (id: number, n: number) => m.set(id, (m.get(id) ?? 0) + n);
    for (const it of items) {
      if (it.component) add(it.component.id, it.quantity);
      if (it.device) {
        const d = parts.find((x) => x?.id === it.device!.id);
        for (const comp of d?.components ?? []) add(comp.id, it.quantity * comp.quantity);
      }
    }
    return m;
    // `parts` zmienia się razem z `partsKey` (czas pobrania szczegółów urządzeń).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, partsKey]);
}

export function PartChips({ parts, owned }: { parts: { component_id: number; part_number: string; quantity: number }[]; owned: Map<number, number> }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <View style={st.parts}>
      {parts.map((p) => {
        const have = (owned.get(p.component_id) ?? 0) >= p.quantity;
        return (
          <Pressable
            key={p.component_id}
            onPress={() => router.push(`/component/${p.component_id}`)}
            style={[st.part, have ? { borderColor: c.good, backgroundColor: c.goodSoft } : { borderColor: c.alertLine, borderStyle: 'dashed' }]}>
            <Icon name={have ? 'check' : 'chip'} size={14} color={have ? c.good : c.alert} />
            <Txt size={14} color={have ? c.good : c.alert}>{p.part_number}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function craftProgress(parts: { component_id: number; quantity: number }[], owned: Map<number, number>) {
  const got = parts.filter((p) => (owned.get(p.component_id) ?? 0) >= p.quantity).length;
  return { got, need: parts.length };
}

export function CraftCard({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const q = useInstruction(id);
  const owned = useOwnedComponents();
  const i = q.data;
  if (!i) return <View style={[st.card, { borderColor: c.line, backgroundColor: c.panel, minHeight: 160 }]} />;
  const { got, need } = craftProgress(i.components, owned);
  const full = need > 0 && got === need;
  return (
    <Pressable
      testID="duck-craft-card"
      onPress={() => router.push(`/instruction/${id}`)}
      style={({ hovered }: { hovered?: boolean }) => [st.card, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Txt bold size={18}>{i.title}</Txt>
      <View style={st.author}>
        <Icon name="user" size={13} color={c.muted} />
        <Txt size={13} color={c.muted}>{i.author.username}</Txt>
      </View>
      <PartChips parts={i.components} owned={owned} />
      <Meter value={need ? got / need : 0} full={full} />
      <View style={st.foot}>
        <Txt size={14} color={c.muted}>{`${got}/${need} części w zapasie`}</Txt>
        <Txt size={14} color={c.muted}>{full ? 'gotowe do zrobienia' : `brakuje ${need - got}`}</Txt>
      </View>
    </Pressable>
  );
}

export function CraftGrid({ ids }: { ids: number[] }) {
  return (
    <View style={st.grid}>
      {ids.map((id) => (
        <View key={id} style={st.cell}>
          <CraftCard id={id} />
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  card: { padding: 18, gap: 12, borderWidth: 1, flex: 1 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 9, borderWidth: 1 },
  foot: { flexDirection: 'row', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 30 },
  cell: { flexBasis: 380, flexGrow: 1, maxWidth: 620 },
});
