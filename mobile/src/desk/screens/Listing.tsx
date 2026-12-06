/**
 * Okno ogłoszenia na PC: zdjęcie, typ, cena z porównaniem do mediany, przedmiot w katalogu,
 * zaufanie, opis, usterki, akcje (Napisz / Potwierdzam albo Sprzedane / Edytuj / Zamknij),
 * rozmowa jak na OLX, wystawiający i mała mapa.
 */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useConversations } from '@/features/community/api';
import { useCloseListing, useListing, useMarkSold, useUsers, useVoteListing } from '@/features/market/api';
import type { ListingDetail } from '@/features/market/types';
import { useSettings } from '@/settings/SettingsProvider';

import { TileMap } from '../map/TileMap';
import { DeskPage } from '../shell/DeskPage';
import { CITIES } from '../state';
import { useDesk } from '../theme/useDesk';
import { ChatBox } from '../ui/ChatBox';
import { distanceKm, formatDate, formatPrice } from '../ui/format';
import { Btn, Crumbs, Field, Icon, Input, QueryGate, SectionTitle, TrustBadge, Txt, TypeTag, TYPE_LABEL, UserCard } from '../ui/kit';
import { PriceText, useDistance } from '../ui/listing';
import { Photo } from '../ui/Photo';
import { Select } from '../ui/Select';

function nearestCity(lat: number, lng: number): string {
  return Object.entries(CITIES).sort((a, b) => distanceKm(a[1], [lat, lng]) - distanceKm(b[1], [lat, lng]))[0][0];
}

function MedianCompare({ l }: { l: ListingDetail }) {
  const c = useDesk();
  const med = l.medians?.all?.median_price ?? null;
  if (med == null) return l.type === 'sell' ? <Txt size={16} color={c.muted}>brak mediany</Txt> : null;
  const label = `mediana sprzedaży ${formatPrice(med)}`;
  if (l.type !== 'sell' || l.price == null || med === 0) return <Txt size={16} color={c.muted}>{label}</Txt>;
  const d = Math.round(((l.price - med) / med) * 100);
  return (
    <Txt size={16} color={c.muted}>
      {label}{' '}
      <Txt bold size={16} color={d > 0 ? c.accent : c.good}>{`${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${Math.abs(d)}%`}</Txt>
    </Txt>
  );
}

function SoldModal({ l, onClose }: { l: ListingDetail; onClose: () => void }) {
  const c = useDesk();
  const users = useUsers();
  const convs = useConversations();
  const sold = useMarkSold();
  const { settings } = useSettings();
  const [price, setPrice] = useState(l.price != null ? String(l.price) : '');
  const talked = (convs.data?.items ?? []).filter((x) => x.listing_id === l.id).map((x) => x.with_username);
  const people = useMemo(
    () => [...new Set([...talked, ...(users.data?.items ?? []).map((u) => u.username)])].filter((u) => u !== settings.username),
    [talked, users.data, settings.username],
  );
  const [buyer, setBuyer] = useState<string>('');
  const chosen = buyer || people[0] || '';
  const give = l.type === 'give';
  const submit = () => {
    const value = give ? 0 : Number(price.replace(',', '.'));
    if (!chosen || (!give && !(value >= 0))) return;
    sold.mutate({ id: l.id, buyer_username: chosen, sold_price: value }, { onSuccess: onClose });
  };
  return (
    <View style={[StyleSheet.absoluteFill, st.back, { backgroundColor: 'rgba(0,0,0,0)' }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: 0.75 }]} />
      <View style={[st.modal, { borderColor: c.accentLine, backgroundColor: c.bg }]}>
        <Txt caps size={14} color={c.content}>{give ? 'Oddane' : 'Sprzedane'}</Txt>
        <Txt bold size={26}>{l.title}</Txt>
        {give ? null : (
          <Field label="Cena sprzedaży">
            <View style={st.priceRow}>
              <Input value={price} onChangeText={setPrice} keyboardType="numeric" style={{ flex: 1, fontSize: 24 }} />
              <View style={[st.zl, { borderColor: c.line2 }]}><Txt size={18} color={c.muted}>zł</Txt></View>
            </View>
          </Field>
        )}
        <Field label={give ? 'Komu' : 'Kupujący'}>
          <Select value={chosen} onChange={setBuyer} options={people.map((u) => ({ value: u, label: u }))} />
        </Field>
        <Txt size={14} color={c.muted}>Ogłoszenie się zamknie.</Txt>
        {sold.error ? <Txt size={14} color={c.alert}>{describeError(sold.error)}</Txt> : null}
        <View style={st.two}>
          <Btn label="Zatwierdź" icon="check" onPress={submit} busy={sold.isPending} style={{ flex: 1 }} />
          <Btn label="Anuluj" ghost onPress={onClose} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

export function DeskListing({ id, withUser }: { id: number; withUser?: string }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const q = useListing(id);
  const vote = useVoteListing();
  const close = useCloseListing();
  const convs = useConversations();
  const [modal, setModal] = useState(false);
  const [chatWith, setChatWith] = useState<string | null>(withUser ?? null);
  const l = q.data;
  const dist = useDistance(l ?? { latitude: null, longitude: null });
  const mine = !!l && l.seller.username === settings.username;
  const partners = (convs.data?.items ?? []).filter((x) => x.listing_id === id);
  const partner = mine ? chatWith ?? partners[0]?.with_username ?? null : null;
  const error = vote.error ?? close.error;

  return (
    <View style={{ flex: 1 }}>
      <DeskPage>
        <QueryGate loading={q.isLoading} error={q.error}>
          {l ? (
            <>
              <Crumbs items={[{ label: 'Market', href: '/market' }, { label: TYPE_LABEL[l.type] }, { label: l.title }]} />
              <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
                <Photo
                  type="listing"
                  id={l.id}
                  fallback={l.item ? { type: l.item.item_type, id: l.item.id } : undefined}
                  icon={l.item?.item_type === 'device' ? 'device' : 'chip'}
                  iconSize={110}
                  credit
                  style={[st.photo, { borderRightColor: c.line }]}
                />
                <View style={st.info}>
                  <View style={st.top}>
                    <TypeTag type={l.type} big />
                    <Txt size={15} color={c.muted}>{`wystawione ${formatDate(l.created_at)}`}</Txt>
                  </View>
                  <Txt bold size={40} style={{ lineHeight: 46 }}>{l.title}</Txt>
                  <View style={st.priceLine}>
                    <PriceText listing={l} size={46} />
                    <MedianCompare l={l} />
                  </View>
                  {l.item ? (
                    <Pressable
                      onPress={() => router.push(l.item!.item_type === 'device' ? `/device/${l.item!.id}` : `/component/${l.item!.id}`)}
                      style={({ hovered }: { hovered?: boolean }) => [st.itemLink, { borderColor: hovered ? c.content : c.contentLine, backgroundColor: c.contentSoft }]}>
                      <Icon name={l.item.item_type === 'device' ? 'device' : 'chip'} size={26} color={c.content} />
                      <View style={{ flex: 1 }}>
                        <Txt caps size={12} color={c.muted}>przedmiot w katalogu</Txt>
                        <Txt bold size={18}>{l.item.name}</Txt>
                      </View>
                      <Icon name="arrow" size={20} color={c.content} />
                    </Pressable>
                  ) : null}
                  <TrustBadge points={l.trust_points} rank={l.trust_rank} />
                  <Txt size={17}>{l.description || 'Brak opisu.'}</Txt>
                  {l.faults.length ? (
                    <View style={[st.faults, { borderColor: c.alertLine, backgroundColor: c.alertSoft }]}>
                      <Txt caps size={13} color={c.alert}>Usterki egzemplarza</Txt>
                      {l.faults.map((f) => (
                        <View key={f.id} style={st.fault}>
                          <Icon name="close" size={16} color={c.alert} />
                          <Txt size={16}>{f.description}</Txt>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {!l.is_active ? (
                    <View style={[st.closed, { borderColor: c.good, backgroundColor: c.goodSoft }]}>
                      <Icon name="check" size={20} color={c.good} />
                      <Txt bold size={18} color={c.good}>
                        {l.sold_at ? `${l.type === 'give' ? 'Oddane' : `Sprzedane za ${formatPrice(l.sold_price ?? 0)}`}${l.buyer_username ? ` · ${l.buyer_username}` : ''}` : 'Zamknięte'}
                      </Txt>
                    </View>
                  ) : mine ? (
                    <View style={st.actions}>
                      <Btn label={l.type === 'give' ? 'Oddane' : 'Sprzedane'} icon="check" onPress={() => setModal(true)} style={{ flex: 1 }} />
                      <Btn label="Edytuj" icon="pencil" ghost href={`/listing/edit?id=${l.id}`} style={{ flex: 1 }} />
                      <Btn label="Zamknij" icon="close" ghost onPress={() => close.mutate(l.id)} busy={close.isPending} style={{ flex: 1 }} />
                    </View>
                  ) : (
                    <View style={st.actions}>
                      <Btn label="Potwierdzam" icon="check" ghost onPress={() => vote.mutate(l.id)} busy={vote.isPending} disabled={!settings.username} style={{ flex: 1 }} />
                      {l.item ? (
                        <Btn label="W katalogu" icon={l.item.item_type === 'device' ? 'device' : 'chip'} ghost href={l.item.item_type === 'device' ? `/device/${l.item.id}` : `/component/${l.item.id}`} style={{ flex: 1 }} />
                      ) : null}
                    </View>
                  )}
                  {error ? <Txt size={14} color={c.alert}>{describeError(error)}</Txt> : null}
                </View>
              </View>

              <View style={st.cols}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <SectionTitle title={mine ? 'Rozmowy z zainteresowanymi' : `Rozmowa z ${l.seller.username}`} />
                  {mine ? (
                    partners.length ? (
                      <>
                        <View style={st.tabs}>
                          {partners.map((p) => (
                            <Pressable key={p.with_username} onPress={() => setChatWith(p.with_username)} style={[st.tabBtn, { borderBottomColor: partner === p.with_username ? c.content : 'transparent' }]}>
                              <Txt size={15} color={partner === p.with_username ? c.content : c.muted}>{`${p.with_username}${p.unread ? ` · ${p.unread}` : ''}`}</Txt>
                            </Pressable>
                          ))}
                        </View>
                        <ChatBox listingId={l.id} withUser={partner} />
                      </>
                    ) : (
                      <Txt size={15} color={c.muted}>Brak rozmów.</Txt>
                    )
                  ) : (
                    <ChatBox listingId={l.id} withUser={null} />
                  )}
                </View>
                <View style={st.side}>
                  <SectionTitle title={l.type === 'seek' ? 'Szuka' : 'Wystawia'} />
                  <UserCard username={l.seller.username} level={l.seller.level} note={mine ? 'to Ty' : undefined} />
                  {l.latitude != null && l.longitude != null ? (
                    <>
                      <SectionTitle title="Lokalizacja" style={{ marginTop: 28 }} />
                      <View style={st.where}>
                        <Icon name="where" size={18} color={c.accent} />
                        <Txt bold size={17}>{nearestCity(l.latitude, l.longitude)}</Txt>
                        {dist ? <Txt size={16} color={c.muted}>{dist}</Txt> : null}
                      </View>
                      <TileMap center={[l.latitude, l.longitude]} zoom={13} height={280} pins={[{ id: l.id, lat: l.latitude, lng: l.longitude, color: c.types[l.type] }]} />
                    </>
                  ) : null}
                </View>
              </View>
            </>
          ) : null}
        </QueryGate>
      </DeskPage>
      {modal && l ? <SoldModal l={l} onClose={() => setModal(false)} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: 'row', borderWidth: 1, marginBottom: 22, minHeight: 440 },
  photo: { flex: 1.15, borderRightWidth: 1, alignSelf: 'stretch' },
  info: { flex: 1, paddingVertical: 30, paddingHorizontal: 34, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 18, flexWrap: 'wrap' },
  itemLink: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1 },
  faults: { padding: 14, borderWidth: 1, gap: 8 },
  fault: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  closed: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderWidth: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  tabs: { flexDirection: 'row', gap: 18, marginBottom: 12 },
  tabBtn: { paddingVertical: 6, borderBottomWidth: 2 },
  where: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 10 },
  back: { zIndex: 60, alignItems: 'center', justifyContent: 'center' },
  modal: { width: 560, padding: 30, gap: 18, borderWidth: 1 },
  priceRow: { flexDirection: 'row', maxWidth: 280 },
  zl: { borderWidth: 1, borderLeftWidth: 0, paddingHorizontal: 16, justifyContent: 'center' },
  two: { flexDirection: 'row', gap: 10 },
});
