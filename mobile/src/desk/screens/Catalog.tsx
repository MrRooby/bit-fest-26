/** Katalog na PC: przełącznik urządzenia / komponenty, kategorie, wyszukiwarka, kafelki albo lista. */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useComponentList, useDeviceList } from '@/features/catalog/api';

import { DeskPage } from '../shell/DeskPage';
import { useDeskState, type ViewMode } from '../state';
import { useDesk } from '../theme/useDesk';
import { Btn, Chip, Empty, Icon, PageHead, QueryGate, Seg, Tag, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { SearchBar } from '../ui/SearchBar';

type Kind = 'devices' | 'components';

/** Dociąga wszystkie strony listy (katalog ma kilkaset wpisów). */
function useAll<T>(q: { data?: { pages: { items: T[] }[] }; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }) {
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
}

export function DeskCatalog({ initialKind = 'devices' }: { initialKind?: Kind }) {
  const c = useDesk();
  const router = useRouter();
  const { views, setView } = useDeskState();
  const view = views.catalog === 'list' ? 'list' : 'tiles';
  const [kind, setKind] = useState<Kind>(initialKind);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('wszystkie');
  const devQ = useDeviceList('', kind === 'devices');
  const compQ = useComponentList({ q: '', category: '', trust: '' }, kind === 'components');
  const devices = useAll(devQ);
  const comps = useAll(compQ);

  const isDev = kind === 'devices';
  const cats = useMemo(() => ['wszystkie', ...new Set((isDev ? devices : comps).map((x) => x.category || 'inne'))], [isDev, devices, comps]);
  const query = q.trim().toLowerCase();
  const devItems = devices.filter((d) => (cat === 'wszystkie' || (d.category || 'inne') === cat) && (!query || `${d.manufacturer} ${d.model} ${d.category ?? ''}`.toLowerCase().includes(query)));
  const compItems = comps.filter((x) => (cat === 'wszystkie' || (x.category || 'inne') === cat) && (!query || `${x.part_number} ${x.name} ${x.manufacturer ?? ''} ${x.category ?? ''}`.toLowerCase().includes(query)));
  const devName = (d: { manufacturer: string; model: string }) => (d.model.startsWith(d.manufacturer) ? d.model : `${d.manufacturer} ${d.model}`);
  const loading = isDev ? devQ.isLoading : compQ.isLoading;
  const error = isDev ? devQ.error : compQ.error;
  const count = isDev ? devItems.length : compItems.length;

  return (
    <DeskPage>
      <PageHead title="Katalog">
        <SearchBar value={q} onChange={setQ} placeholder={isDev ? 'szukaj urządzenia: producent, model' : 'szukaj części: oznaczenie, nazwa'} />
        <View style={{ flex: 1 }} />
        <Seg<Kind>
          value={kind}
          onChange={(k) => {
            setKind(k);
            setCat('wszystkie');
          }}
          options={[
            { key: 'devices', icon: 'device', label: 'Urządzenia' },
            { key: 'components', icon: 'chip', label: 'Komponenty' },
          ]}
        />
        <Seg<ViewMode> value={view} onChange={(m) => setView('catalog', m)} options={[{ key: 'tiles', icon: 'grid', title: 'Kafelki' }, { key: 'list', icon: 'list', title: 'Lista' }]} />
        <Btn ghost icon="scan" label="Skanuj" href="/scanner" />
        <Btn icon="plus" label="Dodaj" href={isDev ? '/device/edit' : '/component/edit'} />
      </PageHead>
      <View style={st.chips}>
        {cats.map((x) => (
          <Chip key={x} label={x} active={x === cat} onPress={() => setCat(x)} />
        ))}
        <View style={{ flex: 1 }} />
        <Txt caps size={13} color={c.muted}>{`${count} ${isDev ? 'urządzeń' : 'komponentów'}`}</Txt>
      </View>
      <QueryGate loading={loading} error={error}>
        {count === 0 ? (
          <Empty text="Brak wyników." />
        ) : isDev ? (
          view === 'tiles' ? (
            <View style={st.tiles}>
              {devItems.map((d) => (
                <Pressable key={d.id} onPress={() => router.push(`/device/${d.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                  <Photo type="device" id={d.id} icon="device" style={{ height: 180 }} />
                  <View style={st.tileBody}>
                    <Txt bold size={17} numberOfLines={2}>{devName(d)}</Txt>
                    <Txt size={13} color={c.muted}>{d.category || 'inne'}</Txt>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {devItems.map((d) => (
                <Pressable key={d.id} onPress={() => router.push(`/device/${d.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                  <Photo type="device" id={d.id} icon="device" style={{ width: 140, height: 90 }} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Txt bold size={18}>{devName(d)}</Txt>
                    <Txt size={14} color={c.muted}>{d.category || 'inne'}</Txt>
                  </View>
                  <Txt caps size={12} color={c.muted}>urządzenie</Txt>
                </Pressable>
              ))}
            </View>
          )
        ) : view === 'tiles' ? (
          <View style={st.tiles}>
            {compItems.map((x) => (
              <Pressable key={x.id} onPress={() => router.push(`/component/${x.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                <View style={[st.chipArt, { backgroundColor: c.panel2 }]}>
                  <Icon name="chip" size={46} color={c.dim} />
                </View>
                <View style={st.tileBody}>
                  <Txt bold size={17} color={c.accent}>{x.part_number}</Txt>
                  <Txt size={15} numberOfLines={2}>{x.name}</Txt>
                  <Txt size={13} color={c.muted}>{[x.manufacturer, x.category].filter(Boolean).join(' · ')}</Txt>
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {compItems.map((x) => (
              <Pressable key={x.id} onPress={() => router.push(`/component/${x.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                <Icon name="chip" size={28} color={c.dim} style={{ width: 40, textAlign: 'center' }} />
                <Txt bold size={17} color={c.accent} style={{ width: 220 }}>{x.part_number}</Txt>
                <Txt size={15} style={{ flex: 1 }}>{x.name}</Txt>
                <Txt size={13} color={c.muted}>{x.manufacturer ?? ''}</Txt>
                {x.category ? <Tag label={x.category} /> : null}
              </Pressable>
            ))}
          </View>
        )}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 22, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  tile: { width: 260, borderWidth: 1 },
  tileBody: { padding: 14, gap: 4 },
  chipArt: { height: 120, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 18, padding: 12, borderWidth: 1 },
});
