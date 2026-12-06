/** Inventory na PC: liczniki zapasu i tabela pozycji z widocznością, usterkami i akcjami. */
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useCatalogCategories } from '@/features/catalog/api';
import { mergeCategoryTrees } from '@/features/catalog/logic';
import { useDebounced } from '@/features/catalog/useDebounced';
import { useBuildable, useInventory } from '@/features/stock/api';
import { faultsLabel } from '@/features/stock/logic';
import type { InventoryItem, ItemKind } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import type { IconName } from '../ui/icons';
import { Btn, Chip, Empty, Icon, PageHead, QueryGate, Seg, Stats, Tag, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { SearchBar } from '../ui/SearchBar';

export { faultsLabel };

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
          <Photo type="component" id={it.component?.id} icon="chip" iconSize={26} style={[st.thumb, { borderColor: c.line }]} />
        )}
      </View>
      <View style={st.cName}>
        <Txt bold size={17}>{itemName(it)}</Txt>
        {it.component ? <Txt size={14} color={c.muted}>{it.component.name}</Txt> : null}
      </View>
      <View style={[st.cType, { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }]}>
        <Tag label={it.device ? 'urządzenie' : 'komponent'} />
        {faults ? <Tag label={faultsLabel(faults)} tone={c.alert} /> : null}
      </View>
      <View style={[st.cQty, { flexDirection: 'row', alignItems: 'baseline', gap: 6 }]}>
        <Txt bold size={22}>{it.quantity}</Txt>
        <Txt size={12} color={c.muted}>szt.</Txt>
      </View>
      <View style={st.cActs}>
        <Mini icon="tag" label="wystaw" href={sellHref(it)} />
        <Mini icon="arrow" label="szczegóły" onPress={open} />
      </View>
    </Pressable>
  );
}

type KindFilter = '' | ItemKind;

export function DeskInventory() {
  const c = useDesk();
  const { settings } = useSettings();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [group, setGroup] = useState('');
  const [category, setCategory] = useState('');
  const debouncedQ = useDebounced(q.trim());
  const allInvQ = useInventory();
  const filteredInvQ = useInventory({ kind, group, category, q: debouncedQ });
  const buildQ = useBuildable();
  const categoriesQ = useCatalogCategories(!!settings.username);

  const items = useAll(allInvQ);
  const hasServerFilters = !!(kind || group || category || debouncedQ);
  const activeInvQ = hasServerFilters ? filteredInvQ : allInvQ;
  const shown = useAll(activeInvQ);
  const buildable = useAll(buildQ);

  const categoryGroups = useMemo(() => {
    const data = categoriesQ.data;
    if (!data) return [];
    if (kind === 'device') return data.devices;
    if (kind === 'component') return data.components;
    return mergeCategoryTrees(data.devices, data.components);
  }, [categoriesQ.data, kind]);

  const selectedGroup = group ? categoryGroups.find((g) => g.name === group) : undefined;
  const showSubcats = !!selectedGroup && selectedGroup.categories.length > 1;

  const pieces = items.reduce((n, it) => n + it.quantity, 0);
  const devices = items.filter((it) => it.device).length;
  const ready = buildable.filter((b) => b.percent >= 100).length;

  return (
    <DeskPage>
      <PageHead title="Inventory">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj w zapasie" />
        <View style={{ flex: 1 }} />
        <Seg<KindFilter>
          value={kind}
          onChange={(k) => {
            setKind(k);
            setGroup('');
            setCategory('');
          }}
          options={[
            { key: '', label: 'Wszystko' },
            { key: 'device', icon: 'device', label: 'Urządzenia' },
            { key: 'component', icon: 'chip', label: 'Komponenty' },
          ]}
        />
        <Btn ghost icon="scan" label="Skanuj" href="/scanner" />
        <Btn icon="plus" label="Dodaj" href="/stock/add" />
      </PageHead>
      {!settings.username ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      ) : (
        <QueryGate loading={activeInvQ.isLoading} error={activeInvQ.error}>
          <Stats
            items={[
              { value: items.length, label: 'pozycji' },
              { value: pieces, label: 'sztuk' },
              { value: devices, label: 'urządzeń do rozbiórki' },
              { value: ready, label: 'instrukcji od ręki' },
            ]}
          />
          {categoryGroups.length ? (
            <>
              <View style={[st.chips, !showSubcats && { marginBottom: 18 }]}>
                <Chip
                  label="Wszystkie"
                  active={!group && !category}
                  onPress={() => {
                    setGroup('');
                    setCategory('');
                  }}
                />
                {categoryGroups.map((g) => (
                  <Chip
                    key={g.name}
                    label={g.name}
                    active={group === g.name}
                    onPress={() => {
                      setGroup(g.name);
                      setCategory('');
                    }}
                  />
                ))}
              </View>
              {showSubcats ? (
                <View style={[st.chips, { marginBottom: 18 }]}>
                  <Chip label="Wszystkie w grupie" active={!category} onPress={() => setCategory('')} />
                  {selectedGroup.categories.map((cat) => (
                    <Chip key={cat} label={cat} active={category === cat} onPress={() => setCategory(cat)} />
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
          <View style={[st.head, { borderBottomColor: c.line2 }]}>
            <View style={st.cThumb} />
            {([['Przedmiot', st.cName], ['Typ', st.cType], ['Ilość', st.cQty]] as const).map(([label, style]) => (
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
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 10, paddingHorizontal: 16, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1 },
  thumb: { width: 64, height: 64, borderWidth: 1 },
  cThumb: { width: 64 },
  cName: { flex: 3, minWidth: 0, gap: 2 },
  cType: { flex: 1.8 },
  cQty: { flex: 1.0 },
  cActs: { width: 230, flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1 },
});
