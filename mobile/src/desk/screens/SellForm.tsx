/**
 * Wystawianie i edycja ogłoszenia na PC: typ, przedmiot (zapas / katalog), tytuł, opis, cena
 * z podpowiedzią mediany, usterki (tylko urządzenia), zdjęcia, lokalizacja z mapą i podgląd.
 */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useAddFault, useAddFaults, useCatalogItem, useDeleteFault, useListing, usePrices, useSaveListing } from '@/features/market/api';
import { buildListingPayload, numberToField, type ListingFormErrors } from '@/features/market/logic';
import type { Listing, ListingType } from '@/features/market/types';
import { useInventoryItem } from '@/features/stock/api';
import { useSettings } from '@/settings/SettingsProvider';

import { TileMap } from '../map/TileMap';
import { DeskPage } from '../shell/DeskPage';
import { CITIES, useDeskState } from '../state';
import { useDesk } from '../theme/useDesk';
import { formatPrice } from '../ui/format';
import { ItemPicker, type PickedItem } from '../ui/ItemPicker';
import { Btn, Crumbs, Empty, Field, Icon, Input, PageHead, Txt, TYPE_LABEL } from '../ui/kit';
import { ListingMini } from '../ui/listing';
import { PhotoDrop, usePhotoDrafts } from '../ui/PhotoDrop';
import { Select } from '../ui/Select';

const TYPES: ListingType[] = ['sell', 'give', 'seek', 'trade'];

type Params = { id?: number; type?: string; componentId?: number; deviceId?: number; title?: string; stockId?: number };

export function DeskSellForm(params: Params) {
  const editing = params.id != null;
  const existing = useListing(params.id ?? null);
  const preKind = params.deviceId != null ? 'device' : params.componentId != null ? 'component' : null;
  const preItem = useCatalogItem(preKind, params.deviceId ?? params.componentId ?? null);
  const stock = useInventoryItem(params.stockId ?? 0);
  const ready = editing ? !!existing.data : preKind ? !!preItem.data || preItem.isError : params.stockId != null ? !!stock.data || stock.isError : true;
  if (!ready) return <DeskPage><Empty text="…" /></DeskPage>;
  return <SellFormBody key={String(params.id ?? 'new')} params={params} />;
}

function SellFormBody({ params }: { params: Params }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const { where } = useDeskState();
  const existing = useListing(params.id ?? null).data;
  const preKind = params.deviceId != null ? 'device' : params.componentId != null ? 'component' : null;
  const preItem = useCatalogItem(preKind, params.deviceId ?? params.componentId ?? null).data;
  const stock = useInventoryItem(params.stockId ?? 0).data;
  const stockItem: PickedItem | null = stock?.device
    ? { kind: 'device', id: stock.device.id, name: `${stock.device.manufacturer} ${stock.device.model}` }
    : stock?.component
      ? { kind: 'component', id: stock.component.id, name: `${stock.component.part_number} · ${stock.component.name}` }
      : null;

  const [type, setType] = useState<ListingType>(existing?.type ?? (TYPES.includes(params.type as ListingType) ? (params.type as ListingType) : 'sell'));
  const [item, setItem] = useState<PickedItem | null>(
    existing?.item ? { kind: existing.item.item_type, id: existing.item.id, name: existing.item.name } : preItem ? { kind: preItem.kind, id: preItem.id, name: preItem.name } : stockItem,
  );
  const [title, setTitle] = useState(existing?.title ?? params.title ?? item?.name ?? '');
  const [desc, setDesc] = useState(existing?.description ?? '');
  const [price, setPrice] = useState(numberToField(existing?.price));
  const [city, setCity] = useState(where);
  const [coords, setCoords] = useState<[number, number]>(
    existing?.latitude != null && existing.longitude != null ? [existing.latitude, existing.longitude] : CITIES[where],
  );
  const [faults, setFaults] = useState<string[]>(stock?.faults.map((f) => f.description) ?? []);
  const [faultText, setFaultText] = useState('');
  const [errors, setErrors] = useState<ListingFormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drafts = usePhotoDrafts();
  const save = useSaveListing();
  const addFaults = useAddFaults();
  const addFault = useAddFault();
  const delFault = useDeleteFault();
  const prices = usePrices(item?.kind ?? null, item?.id ?? null);
  const med = prices.data?.medians.all?.median_price ?? null;
  const isDevice = item?.kind === 'device';

  useEffect(() => {
    if (!title && item) setTitle(item.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  const gps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => setCoords([p.coords.latitude, p.coords.longitude]), () => setFailure('Brak dostępu do lokalizacji.'));
  };

  const preview: Listing = useMemo(
    () => ({
      id: existing?.id ?? 0,
      type,
      title: title || 'Tytuł ogłoszenia',
      description: null,
      component_id: item?.kind === 'component' ? item.id : null,
      device_id: item?.kind === 'device' ? item.id : null,
      price: Number(price.replace(',', '.')) || 0,
      latitude: coords[0],
      longitude: coords[1],
      is_active: true,
      trust_points: 0,
      trust_rank: 'new',
      sold_price: null,
      sold_at: null,
      buyer_username: null,
      seller: { username: settings.username ?? '?', level: 1 },
      created_at: '',
      updated_at: '',
    }),
    [existing?.id, type, title, item, price, coords, settings.username],
  );

  async function submit() {
    setFailure(null);
    const built = buildListingPayload({
      type,
      title,
      description: desc,
      item: item ? { kind: item.kind, id: item.id, name: item.name } : null,
      price,
      latitude: String(coords[0]),
      longitude: String(coords[1]),
    });
    if (built.errors) {
      setErrors(built.errors);
      return;
    }
    if (type === 'sell' && built.payload.price == null) {
      setErrors({ price: 'Podaj cenę.' });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = await save.mutateAsync({ id: existing?.id ?? null, payload: built.payload });
      if (!existing && isDevice && faults.length) await addFaults(saved.id, faults);
      if (drafts.files.length) await drafts.uploadPhotos('listing', saved.id);
      router.replace(`/listing/${saved.id}`);
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!settings.username) {
    return (
      <DeskPage>
        <PageHead title="Wystaw" />
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      </DeskPage>
    );
  }

  return (
    <DeskPage>
      <Crumbs items={[{ label: 'Market', href: '/market' }, { label: existing ? 'Edycja ogłoszenia' : 'Nowe ogłoszenie' }]} />
      <PageHead title={existing ? 'Edytuj' : 'Wystaw'} />
      <View style={st.form}>
        <View style={[st.main, { borderColor: failure || Object.keys(errors).length ? c.alert : c.line, backgroundColor: c.panel }]}>
          <Field label="Typ">
            <View style={st.types}>
              {TYPES.map((t) => {
                const on = type === t;
                return (
                  <Pressable key={t} onPress={() => setType(t)} style={[st.type, { borderColor: on ? c.types[t] : c.line2, backgroundColor: on ? c.types[t] : 'transparent' }]}>
                    <Txt bold caps size={15} color={on ? (t === 'seek' ? c.seekInk : c.bg) : c.types[t]}>{TYPE_LABEL[t]}</Txt>
                  </Pressable>
                );
              })}
            </View>
          </Field>
          <Field label="Przedmiot">
            <ItemPicker value={item} onChange={setItem} />
          </Field>
          <Field label="Tytuł">
            <Input value={title} onChangeText={setTitle} placeholder="np. Oddam routery TP-Link" />
            {errors.title ? <Txt size={14} color={c.alert}>{errors.title}</Txt> : null}
          </Field>
          <Field label="Opis">
            <Input value={desc} onChangeText={setDesc} multiline placeholder="stan, co działa, odbiór lub wysyłka" />
          </Field>
          {type === 'sell' ? (
            <Field label="Cena">
              <View style={st.priceRow}>
                <Input value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="0" style={{ flex: 1, fontSize: 24 }} />
                <View style={[st.zl, { borderColor: c.line2 }]}><Txt size={18} color={c.muted}>zł</Txt></View>
              </View>
              <View style={st.hint}>
                {med != null ? (
                  <>
                    <Txt size={15} color={c.muted}>
                      mediana sprzedaży: <Txt bold size={15} color={c.good}>{formatPrice(med)}</Txt>
                    </Txt>
                    <Btn ghost label="użyj" onPress={() => setPrice(numberToField(med))} />
                  </>
                ) : (
                  <Txt size={15} color={c.muted}>brak mediany</Txt>
                )}
              </View>
              {errors.price ? <Txt size={14} color={c.alert}>{errors.price}</Txt> : null}
            </Field>
          ) : null}
          {isDevice ? (
            <Field label="Usterki egzemplarza">
              {(existing ? existing.faults.map((f) => ({ key: `f${f.id}`, text: f.description, del: () => delFault.mutate(f.id) })) : faults.map((f, i) => ({ key: `n${i}`, text: f, del: () => setFaults((l) => l.filter((_, k) => k !== i)) }))).map((f) => (
                <View key={f.key} style={[st.fault, { borderColor: c.alertLine, backgroundColor: c.alertSoft }]}>
                  <Icon name="close" size={16} color={c.alert} />
                  <Txt size={16} style={{ flex: 1 }}>{f.text}</Txt>
                  <Btn ghost label="usuń" onPress={f.del} />
                </View>
              ))}
              <View style={st.row}>
                <Input value={faultText} onChangeText={setFaultText} placeholder="np. zbity wyświetlacz" style={{ flex: 1 }} />
                <Btn
                  ghost
                  icon="plus"
                  label="Dodaj"
                  onPress={() => {
                    const t = faultText.trim();
                    if (!t) return;
                    if (existing) addFault.mutate({ listingId: existing.id, description: t });
                    else setFaults((l) => [...l, t]);
                    setFaultText('');
                  }}
                />
              </View>
            </Field>
          ) : null}
          <Field label="Zdjęcia">
            <PhotoDrop drafts={drafts} />
          </Field>
        </View>
        <View style={st.side}>
          <Field label="Lokalizacja">
            <View style={st.row}>
              <Select
                value={city}
                onChange={(v) => {
                  setCity(v);
                  setCoords(CITIES[v]);
                }}
                options={Object.keys(CITIES).map((k) => ({ value: k, label: k }))}
                style={{ flex: 1 }}
              />
              <Btn ghost icon="gps" label="GPS" onPress={gps} />
            </View>
            <TileMap center={coords} zoom={13} height={280} pins={[{ id: 0, lat: coords[0], lng: coords[1], color: c.types[type] }]} />
          </Field>
          <Field label="Podgląd">
            <ListingMini listing={preview} />
          </Field>
          {failure ? <Txt size={15} color={c.alert}>{failure}</Txt> : null}
          <Btn big icon="check" label={existing ? 'Zapisz zmiany' : 'Opublikuj ogłoszenie'} onPress={submit} busy={busy} />
        </View>
      </View>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  form: { flexDirection: 'row', gap: 30, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0, padding: 28, gap: 22, borderWidth: 1 },
  side: { width: 440, gap: 22 },
  types: { flexDirection: 'row', gap: 8 },
  type: { flex: 1, paddingVertical: 14, alignItems: 'center', borderWidth: 1 },
  priceRow: { flexDirection: 'row', maxWidth: 280 },
  zl: { borderWidth: 1, borderLeftWidth: 0, paddingHorizontal: 16, justifyContent: 'center' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fault: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
