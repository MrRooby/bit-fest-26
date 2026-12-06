/** Okno komponentu na PC: oznaczenie, opis, akcje, dokumentacja, liczniki, wykresy, urządzenia, instrukcje, market. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useComponent, useInstructionsForComponent, usePrices } from '@/features/catalog/api';

import { ChartPanels } from '../charts/Panels';
import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { CraftGrid } from '../ui/craft';
import { DocLinks, ItemActions, OnMarket } from '../ui/detail';
import { formatPrice } from '../ui/format';
import { Crumbs, Empty, Icon, QueryGate, SectionTitle, Stats, TrustBadge, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { detailStyles as st } from './Device';

export function DeskComponent({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const q = useComponent(id);
  const prices = usePrices('component', id);
  const instrs = useInstructionsForComponent(id);
  const x = q.data;
  const med = prices.data?.medians.all;
  const instrIds = (instrs.data?.items ?? []).map((i) => i.id);

  return (
    <DeskPage>
      <QueryGate loading={q.isLoading} error={q.error}>
        {x ? (
          <>
            <Crumbs items={[{ label: 'Katalog', href: '/catalog' }, { label: 'Komponenty', href: '/catalog?typ=komponenty' }, { label: x.category || 'inne' }]} />
            <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
              <View style={[st.photo, { borderRightColor: c.line, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16 }]}>
                <Icon name="chip" size={190} color={c.content} />
                <Txt bold size={30} color={c.accent} style={{ letterSpacing: 2 }}>{x.part_number}</Txt>
              </View>
              <View style={st.info}>
                <View style={st.kick}>
                  <Txt caps size={14} color={c.content}>{x.category || 'komponent'}</Txt>
                  <Pressable onPress={() => router.push(`/component/edit?id=${x.id}`)} style={st.edit}>
                    <Icon name="pencil" size={14} color={c.muted} />
                    <Txt caps size={13} color={c.muted}>edytuj</Txt>
                  </Pressable>
                </View>
                <Txt bold size={40} color={c.accent} style={{ lineHeight: 46, letterSpacing: 1.5 }}>{x.part_number}</Txt>
                <Txt size={20}>{x.name}</Txt>
                <View style={st.maker}>
                  <Icon name="tag" size={18} color={c.accent} />
                  <Txt size={17} color={c.muted}>{x.manufacturer || 'producent nieznany'}</Txt>
                </View>
                <TrustBadge points={x.trust_points} rank={x.trust_rank} />
                <Txt size={17}>{x.description || 'Brak opisu.'}</Txt>
                <ItemActions kind="component" id={x.id} />
                <DocLinks docs={x.docs} />
              </View>
            </View>
            <Stats
              items={[
                { value: x.devices.length, label: 'urządzeń z tą częścią' },
                { value: instrIds.length, label: 'instrukcji' },
                { value: prices.data?.supply.inventory_users ?? '—', label: 'osób ma w zapasie' },
                { value: med?.median_price != null ? formatPrice(med.median_price) : '—', label: med?.median_price != null ? `mediana z ${med.sales_count} sprzedaży` : 'brak sprzedaży' },
              ]}
            />
            <ChartPanels kind="component" id={x.id} />
            <View style={st.cols}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SectionTitle title="Występuje w urządzeniach" />
                {x.devices.length ? (
                  <View style={own.tiles}>
                    {x.devices.map((d) => (
                      <Pressable
                        key={d.id}
                        onPress={() => router.push(`/device/${d.id}`)}
                        style={({ hovered }: { hovered?: boolean }) => [own.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                        <Photo type="device" id={d.id} icon="device" style={{ height: 130 }} />
                        <View style={{ padding: 12, gap: 4 }}>
                          <Txt bold size={16}>{d.model.startsWith(d.manufacturer) ? d.model : `${d.manufacturer} ${d.model}`}</Txt>
                          <Txt size={13} color={c.muted}>{`${d.quantity}× w urządzeniu`}</Txt>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Empty text="Brak urządzeń." />
                )}
                <SectionTitle title="Do czego się przyda" style={{ marginTop: 30 }} />
                {instrIds.length ? <CraftGrid ids={instrIds} /> : <Empty text="Brak instrukcji." />}
              </View>
              <View style={st.side}>
                <OnMarket kind="component" id={x.id} />
              </View>
            </View>
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

const own = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: 220, borderWidth: 1 },
});
