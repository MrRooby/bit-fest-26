/** Inventory na PC: liczniki zapasu i tabela pozycji z widocznością, usterkami i akcjami. */
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useBuildable, useInventory } from '@/features/stock/api';
import type { InventoryItem } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import type { IconName } from '../ui/icons';
import { Btn, Empty, Icon, PageHead, QueryGate, Stats, Tag, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { SearchBar } from '../ui/SearchBar';

/** Dociąga wszystkie strony listy. */
function useAll<T>(q: { data?: { pages: { items: T[] }[] }; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }) {
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
}

export function itemName(it: InventoryItem): string {
  if (it.device) return it.device.model.startsWith(it.device.manufacturer) ? it.device.model : `${it.device.manufacturer} ${it.device.model}`;
  return it.component?.part_number ?? '';
}

/** Adres formularza ogłoszenia z pozycji zapasu. */
export function sellHref(it: InventoryItem): Href {
  const item = it.device ? `device_id=${it.device.id}` : `component_id=${it.component?.id ?? ''}`;
  return `/listing/edit?stock=${it.id}&${item}` as Href;
}

export function faultsLabel(n: number): string {
  const tens = n % 100;
  const ones = n % 10;
  if (n === 1) return '1 usterka';
  return `${n} ${ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'usterki' : 'usterek'}`;
}

/** Mały przycisk z obramowaniem (akcje w wierszu, usuwanie usterki). */
export function Mini({ label, icon, href, onPress, disabled }: { label: string; icon?: IconName; href?: Href; onPress?: () => void; disabled?: boolean }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => (onPress ? onPress() : href ? router.push(href) : undefined)}
      style={({ hovered }: { hovered?: boolean }) => [st.mini, { borderColor: hovered ? c.accentLine : c.line2, opacity: disabled ? 0.4 : 1 }]}>
      {({ hovered }: { hovered?: boolean }) => (
        <>
          {icon ? <Icon name={icon} size={14} color={hovered ? c.accent : c.muted} /> : null}
          <Txt caps size={12} color={hovered ? c.accent : c.muted}>{label}</Txt>
        </>
      )}
    </Pressable>
  );
}

function Row({ it }: { it: InventoryItem }) {
  const c = useDesk();
  const router = useRouter();
  const open = () => router.push(`/stock/${it.id}`);
  const faults = it.device ? it.faults.length : 0;
  return (
    <Pressable onPress={open} style={({ hovered }: { hovered?: boolean }) => [st.row, { borderBottomColor: c.line, backgroundColor: hovered ? c.panel : 'transparent' }]}>
      <View style={st.cThumb}>
        {it.device ? (
          <Photo type="device" id={it.device.id} icon="device" iconSize={26} style={[st.thumb, { borderColor: c.line }]} />
        ) : (
          <View style={[st.thumb, { borderColor: c.line, backgroundColor: c.panel2, alignItems: 'center', justifyContent: 'center' }]}>
            <Icon name="chip" size={26} color={c.dim} />
          </View>
        )}
      </View>
      <View style={st.cName}>
        <Txt bold size={17}>{itemName(it)}</Txt>
        {it.component ? <Txt size={14} color={c.muted}>{it.component.name}</Txt> : null}
      </View>
      <View style={st.cType}>
        <Tag label={it.device ? 'urządzenie' : 'komponent'} />
      </View>
      <View style={[st.cQty, { flexDirection: 'row', alignItems: 'baseline', gap: 6 }]}>
        <Txt bold size={22}>{it.quantity}</Txt>
        <Txt size={12} color={c.muted}>szt.</Txt>
      </View>
      <View style={[st.cVis, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
        {it.is_public ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="eye" size={15} color={c.good} />
            <Txt size={14} color={c.good}>publiczne</Txt>
          </View>
        ) : (
          <Txt size={14} color={c.muted}>prywatne</Txt>
        )}
        {faults ? <Tag label={faultsLabel(faults)} tone={c.alert} /> : null}
      </View>
      <View style={st.cActs}>
        <Mini icon="tag" label="wystaw" href={sellHref(it)} />
        <Mini icon="arrow" label="szczegóły" onPress={open} />
      </View>
    </Pressable>
  );
}

export function DeskInventory() {
  const c = useDesk();
  const { settings } = useSettings();
  const [q, setQ] = useState('');
  const invQ = useInventory();
  const buildQ = useBuildable();
  const items = useAll(invQ);
  const buildable = useAll(buildQ);
  const query = q.trim().toLowerCase();
  const shown = items.filter((it) => !query || `${itemName(it)} ${it.component?.name ?? ''}`.toLowerCase().includes(query));
  const pieces = items.reduce((n, it) => n + it.quantity, 0);
  const devices = items.filter((it) => it.device).length;
  const ready = buildable.filter((b) => b.percent >= 100).length;

  return (
    <DeskPage>
      <PageHead title="Inventory">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj w zapasie" />
        <View style={{ flex: 1 }} />
        <Btn ghost icon="scan" label="Skanuj" href="/scanner" />
        <Btn icon="plus" label="Dodaj" href="/stock/add" />
      </PageHead>
      {!settings.username ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      ) : (
        <QueryGate loading={invQ.isLoading} error={invQ.error}>
          <Stats
            items={[
              { value: items.length, label: 'pozycji' },
              { value: pieces, label: 'sztuk' },
              { value: devices, label: 'urządzeń do rozbiórki' },
              { value: ready, label: 'instrukcji od ręki' },
            ]}
          />
          <View style={[st.head, { borderBottomColor: c.line2 }]}>
            <View style={st.cThumb} />
            {([['Przedmiot', st.cName], ['Typ', st.cType], ['Ilość', st.cQty], ['Widoczność', st.cVis]] as const).map(([label, style]) => (
              <View key={label} style={style}>
                <Txt caps size={12} color={c.muted}>{label}</Txt>
              </View>
            ))}
            <View style={st.cActs} />
          </View>
          {shown.length ? shown.map((it) => <Row key={it.id} it={it} />) : <Empty text={items.length ? 'Brak wyników.' : 'Zapas jest pusty.'} />}
        </QueryGate>
      )}
    </DeskPage>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 10, paddingHorizontal: 16, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1 },
  thumb: { width: 64, height: 64, borderWidth: 1 },
  cThumb: { width: 64 },
  cName: { flex: 3, minWidth: 0, gap: 2 },
  cType: { flex: 1.3 },
  cQty: { flex: 0.9 },
  cVis: { flex: 1.6 },
  cActs: { width: 230, flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1 },
});
