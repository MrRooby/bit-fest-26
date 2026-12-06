/** Okno urządzenia na PC: zdjęcie, opis, zaufanie, akcje, dokumentacja, liczniki, wykresy, części, market. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDevice, usePrices } from '@/features/catalog/api';
import { resolveCatalogPrice } from '@/features/catalog/valuation';

import { ChartPanels } from '../charts/Panels';
import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { DocLinks, ItemActions, OnMarket } from '../ui/detail';
import { formatPrice } from '../ui/format';
import { Crumbs, Empty, Icon, QueryGate, SectionTitle, Stats, TrustBadge, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';

export function DeskDevice({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const q = useDevice(id);
  const prices = usePrices('device', id);
  const d = q.data;
  const med = prices.data?.medians.all;
  const groups = new Map<string, NonNullable<typeof d>['components']>();
  for (const comp of d?.components ?? []) {
    const k = comp.category || 'inne';
    groups.set(k, [...(groups.get(k) ?? []), comp]);
  }
  const pieces = (d?.components ?? []).reduce((n, x) => n + x.quantity, 0);
  const name = d ? (d.model.startsWith(d.manufacturer) ? d.model : `${d.manufacturer} ${d.model}`) : '';
  const resolved = d
    ? resolveCatalogPrice({
        type: 'device',
        id: d.id,
        category: d.category,
        name,
        medianPrice: d.median_price,
        hasFreeListing: d.has_free_listing,
        activeListingType: d.active_listing_type,
      })
    : null;
  const priceStat =
    med?.median_price != null
      ? { value: formatPrice(med.median_price), label: `mediana z ${med.sales_count} sprzedaży` }
      : resolved?.kind === 'real'
        ? { value: resolved.label, label: 'mediana z aktywnych ofert' }
        : resolved?.kind === 'offer'
          ? { value: resolved.label, label: 'aktywna oferta' }
          : { value: resolved?.label ?? '—', label: 'wycena orientacyjna' };

  return (
    <DeskPage>
      <QueryGate loading={q.isLoading} error={q.error}>
        {d ? (
          <>
            <Crumbs items={[{ label: 'Katalog', href: '/catalog' }, { label: 'Urządzenia', href: '/catalog' }, { label: d.category || 'inne' }]} />
            <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
              <Photo type="device" id={d.id} icon="device" iconSize={110} credit style={[st.photo, { borderRightColor: c.line }]} />
              <View style={st.info}>
                <View style={st.kick}>
                  <Txt caps size={14} color={c.content}>{d.category || 'urządzenie'}</Txt>
                  <Pressable onPress={() => router.push(`/device/edit?id=${d.id}`)} style={st.edit}>
                    <Icon name="pencil" size={14} color={c.muted} />
                    <Txt caps size={13} color={c.muted}>edytuj</Txt>
                  </Pressable>
                </View>
                <Txt bold size={40} style={{ lineHeight: 46 }}>{name}</Txt>
                <View style={st.maker}>
                  <Icon name="tag" size={18} color={c.accent} />
                  <Txt size={17} color={c.muted}>{d.manufacturer}</Txt>
                </View>
                <TrustBadge points={d.trust_points} rank={d.trust_rank} />
                <Txt size={17}>{d.description || 'Brak opisu.'}</Txt>
                {d.trade_names.length || d.eans.length ? (
                  <View style={{ gap: 6 }}>
                    {d.trade_names.length ? (
                      <Txt size={15}>
                        <Txt caps size={13} color={c.muted}>Nazwy handlowe </Txt>
                        {d.trade_names.map((t) => t.trade_name).join(', ')}
                      </Txt>
                    ) : null}
                    {d.eans.length ? (
                      <Txt size={15}>
                        <Txt caps size={13} color={c.muted}>EAN </Txt>
                        {d.eans.map((e) => e.ean).join(', ')}
                      </Txt>
                    ) : null}
                  </View>
                ) : null}
                <ItemActions kind="device" id={d.id} />
                <DocLinks docs={d.docs} />
              </View>
            </View>
            <Stats
              items={[
                { value: d.components.length, label: 'typów części w środku' },
                { value: pieces, label: 'sztuk do odzysku' },
                { value: prices.data?.supply.inventory_users ?? '—', label: 'osób ma w zapasie' },
                priceStat,
              ]}
            />
            <ChartPanels kind="device" id={d.id} />
            <View style={st.cols}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SectionTitle title="Co jest w środku" />
                {groups.size === 0 ? (
                  <Empty text="Brak części." />
                ) : (
                  [...groups.entries()].map(([cat, list]) => (
                    <View key={cat} style={{ marginBottom: 18 }}>
                      <Txt caps size={13} color={c.content} style={{ marginBottom: 8 }}>{`${cat} · ${list.length}`}</Txt>
                      {list.map((p, i) => (
                        <Pressable
                          key={p.id}
                          onPress={() => router.push(`/component/${p.id}`)}
                          style={({ hovered }: { hovered?: boolean }) => [st.part, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: hovered ? c.panel2 : c.panel, borderTopWidth: i ? 0 : 1 }]}>
                          <Txt bold size={17} color={c.accent} style={{ width: 220 }}>{p.part_number}</Txt>
                          <Txt size={15} style={{ flex: 1 }}>{p.name}</Txt>
                          <Txt bold size={16} color={c.accent}>{`${p.quantity}×`}</Txt>
                          <Icon name="right" size={18} color={c.dim} />
                        </Pressable>
                      ))}
                    </View>
                  ))
                )}
              </View>
              <View style={st.side}>
                <OnMarket kind="device" id={d.id} />
              </View>
            </View>
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

export const detailStyles = StyleSheet.create({
  hero: { flexDirection: 'row', borderWidth: 1, marginBottom: 22, minHeight: 420 },
  photo: { flex: 1.15, borderRightWidth: 1, alignSelf: 'stretch' },
  info: { flex: 1, paddingVertical: 30, paddingHorizontal: 34, gap: 14 },
  kick: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  maker: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 13, paddingHorizontal: 16, borderWidth: 1 },
});
const st = detailStyles;
