/**
 * Market z projektu (`market()`, market.png): filtr typu, rodzaj przedmiotu, Lista / Mapa,
 * „Dodaj ogłoszenie” i lista ogłoszeń. Domyślnie tylko aktywne.
 * Mapa: Leaflet z OpenStreetMap (features/market/map), pod nią lista ogłoszeń z lokalizacją.
 * Parametry trasy `component_id` / `device_id` zawężają listę do jednego przedmiotu.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';

import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

import { useListings, useMapListings } from '@/features/market/api';
import { ListingCard } from '@/features/market/components/ListingCard';
import { MarketActions, type MarketAction } from '@/features/market/components/MarketActions';
import { ErrorCard, Loading } from '@/features/market/components/QueryState';
import { Select } from '@/features/market/components/Select';
import { TypeFilter } from '@/features/market/components/TypeFilter';
import { ListingMap } from '@/features/market/map/ListingMap';
import type { MapPoint } from '@/features/market/map/mapHtml';
import { useT } from '@/i18n/useT';
import {
  ITEM_KIND_OPTIONS,
  LISTING_TYPE_LABELS,
  filterListings,
  hasLocation,
  idParam,
  listingPriceLabel,
  type ItemKindFilter,
  type TypeFilter as TypeFilterValue,
} from '@/features/market/logic';
import { DeskMarket } from '@/desk/screens/Market';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneMarketScreen() {
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ component_id?: string; device_id?: string }>();
  const componentId = idParam(params.component_id);
  const deviceId = componentId == null ? idParam(params.device_id) : null;

  const [type, setType] = useState<TypeFilterValue>('all');
  const [itemKind, setItemKind] = useState<ItemKindFilter>('all');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [mode, setMode] = useState<'list' | 'map'>('list');
  // Jak w projekcie: przycisk podświetla się dopiero po wybraniu.
  const [selected, setSelected] = useState<MarketAction | null>(null);

  const listings = useListings({
    type: type === 'all' ? null : type,
    includeClosed,
    componentId,
    deviceId,
  });
  const mapListings = useMapListings(mode === 'map');

  const visible = useMemo(
    () => filterListings(listings.data?.pages.flatMap((p) => p.items) ?? [], 'all', itemKind),
    [listings.data, itemKind],
  );
  const located = useMemo(() => {
    const items = (mapListings.data?.items ?? []).filter(
      (l) => (componentId == null || l.component_id === componentId) && (deviceId == null || l.device_id === deviceId),
    );
    return filterListings(items, type, itemKind);
  }, [mapListings.data, type, itemKind, componentId, deviceId]);
  const mapPoints = useMemo<MapPoint[]>(
    () =>
      located.filter(hasLocation).map((l) => ({
        id: l.id,
        lat: Number(l.latitude),
        lng: Number(l.longitude),
        title: l.title,
        subtitle: `${t(LISTING_TYPE_LABELS[l.type])} · ${t(listingPriceLabel(l))}`,
      })),
    [located, t],
  );

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Market" description="Ogłoszenia w okolicy." />
        <OfflineNotice />
      </Screen>
    );
  }

  function onAction(action: MarketAction) {
    setSelected(action);
    if (action === 'add') router.push('/listing/edit');
    else setMode(action);
  }

  const active = mode === 'map' ? mapListings : listings;

  return (
    <Screen
      refreshing={active.isRefetching}
      onRefresh={() => {
        void active.refetch();
      }}
    >
      <Heading title="Market" description="Ogłoszenia w okolicy." />
      <TypeFilter
        value={type}
        onChange={setType}
        includeClosed={includeClosed}
        onToggleClosed={() => setIncludeClosed((v) => !v)}
      />
      <Select label="Rodzaj przedmiotu" options={ITEM_KIND_OPTIONS} value={itemKind} onChange={setItemKind} />
      <MarketActions selected={selected} onPress={onAction} />

      {componentId != null || deviceId != null ? (
        <Card notice>
          <AppText variant="p" style={{ marginTop: 0 }}>
            Ogłoszenia jednego przedmiotu z katalogu.
          </AppText>
          <Button
            label="Pokaż wszystkie"
            variant="secondary"
            onPress={() => router.setParams({ component_id: undefined, device_id: undefined })}
          />
        </Card>
      ) : null}

      {mode === 'map' ? (
        <>
          <ListingMap points={mapPoints} onOpen={(id) => router.push(`/listing/${id}`)} />
          {mapListings.isPending ? (
            <Loading />
          ) : mapListings.isError ? (
            <ErrorCard error={mapListings.error} onRetry={() => void mapListings.refetch()} />
          ) : located.length ? (
            located.map((l) => <ListingCard key={l.id} listing={l} showLocation />)
          ) : (
            <AppText variant="p">Brak ogłoszeń z lokalizacją dla tego filtra.</AppText>
          )}
        </>
      ) : listings.isPending ? (
        <Loading />
      ) : listings.isError ? (
        <ErrorCard error={listings.error} onRetry={() => void listings.refetch()} />
      ) : (
        <>
          {visible.length ? (
            visible.map((l) => <ListingCard key={l.id} listing={l} />)
          ) : (
            <AppText variant="p">Brak ogłoszeń dla tego filtra.</AppText>
          )}
          {listings.hasNextPage ? (
            <Button
              label="Pokaż więcej"
              variant="muted"
              loading={listings.isFetchingNextPage}
              onPress={() => void listings.fetchNextPage()}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

export default function MarketScreen() {
  return useWideLayout() ? <DeskMarket /> : <PhoneMarketScreen />;
}
