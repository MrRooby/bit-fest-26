/**
 * Market z projektu (`market()`, market.png): filtr typu, rodzaj przedmiotu, Lista / Mapa,
 * „Dodaj ogłoszenie” i lista ogłoszeń. Domyślnie tylko aktywne.
 * Mapa: Leaflet z OpenStreetMap (features/market/map) rozciągnięta na pozostałą wysokość ekranu.
 * Parametry trasy `component_id` / `device_id` zawężają listę do jednego przedmiotu.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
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
import { ListingMap } from '@/features/market/map/ListingMap';
import type { MapPoint } from '@/features/market/map/mapHtml';
import { DeskMarket } from '@/desk/screens/Market';
import { useWideLayout } from '@/navigation/useWideLayout';

function listingsCountWord(count: number): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return 'ogłoszenie';
  const last = n % 10;
  const lastTwo = n % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'ogłoszenia';
  return 'ogłoszeń';
}

function PhoneMarketScreen() {
  const router = useRouter();
  const t = useT();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ component_id?: string; device_id?: string }>();
  const componentId = idParam(params.component_id);
  const deviceId = componentId == null ? idParam(params.device_id) : null;

  const [type, setType] = useState<TypeFilterValue>('all');
  const [itemKind, setItemKind] = useState<ItemKindFilter>('all');
  const [mode, setMode] = useState<MarketAction | null>(componentId != null || deviceId != null ? 'list' : null);

  const listings = useListings({
    type: type === 'all' ? null : type,
    includeClosed: false,
    componentId,
    deviceId,
    enabled: mode === 'list',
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

  const active = mode === 'map' ? mapListings : listings;
  const refreshing = active.isRefetching && !listings.isFetchingNextPage;

  const header = (
    <View>
      <Heading title="Market" />
      <Button label="Dodaj ogłoszenie" icon={Plus} onPress={() => router.push('/listing/edit')} style={styles.addListing} />
      <AppText variant="p" style={styles.subtitle}>
        Ogłoszenia w okolicy.
      </AppText>
      <TypeFilter value={type} onChange={setType} />
      <Select label="Rodzaj przedmiotu" options={ITEM_KIND_OPTIONS} value={itemKind} onChange={setItemKind} />
      <MarketActions selected={mode} onPress={(action) => setMode(action)} />

      {componentId != null || deviceId != null ? (
        <Card notice>
          <AppText variant="p" style={styles.flat}>
            Ogłoszenia jednego przedmiotu z katalogu.
          </AppText>
          <Button
            label="Pokaż wszystkie"
            variant="secondary"
            onPress={() => router.setParams({ component_id: undefined, device_id: undefined })}
          />
        </Card>
      ) : null}
    </View>
  );

  if (mode === null) {
    return <Screen>{header}</Screen>;
  }

  return (
    <Screen fixed>
      {mode === 'map' ? (
        <View style={styles.mapWrap}>
          {header}
          {mapListings.isPending ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <AppText variant="small">Wczytywanie ogłoszeń na mapie…</AppText>
            </View>
          ) : mapListings.isError ? (
            <View style={styles.statusRow}>
              <AppText raw variant="small" color={colors.red} style={styles.errorText} numberOfLines={2}>
                {describeError(mapListings.error)}
              </AppText>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void mapListings.refetch()}>
                <AppText variant="small" bold color={colors.accent}>
                  Spróbuj ponownie
                </AppText>
              </Pressable>
            </View>
          ) : (
            <AppText raw variant="small" style={styles.status}>
              {`${t('Na mapie')}: ${located.length} ${t(listingsCountWord(located.length))}`}
            </AppText>
          )}
          <ListingMap fill points={mapPoints} onOpen={(id) => router.push(`/listing/${id}`)} />
        </View>
      ) : (
        <FlatList
          data={listings.isPending || listings.isError ? [] : visible}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => <ListingCard listing={item} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            listings.isPending ? (
              <Loading />
            ) : listings.isError ? (
              <ErrorCard error={listings.error} onRetry={() => void listings.refetch()} />
            ) : listings.hasNextPage ? (
              <Card notice>
                <AppText variant="p" style={styles.flat}>
                  Brak pasujących ogłoszeń na wczytanych stronach.
                </AppText>
                <Button
                  label="Załaduj kolejną stronę"
                  variant="secondary"
                  loading={listings.isFetchingNextPage}
                  onPress={() => void listings.fetchNextPage()}
                />
              </Card>
            ) : (
              <AppText variant="p">Brak ogłoszeń dla tego filtra.</AppText>
            )
          }
          ListFooterComponent={
            !listings.isPending && !listings.isError && visible.length > 0 && listings.hasNextPage ? (
              <Button
                label="Pokaż więcej"
                variant="muted"
                loading={listings.isFetchingNextPage}
                onPress={() => void listings.fetchNextPage()}
                style={styles.more}
              />
            ) : undefined
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (listings.hasNextPage && !listings.isFetchingNextPage) void listings.fetchNextPage();
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void listings.refetch();
              }}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.panel}
            />
          }
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  addListing: { marginTop: 2 },
  subtitle: { marginBottom: 0 },
  mapWrap: { flex: 1 },
  status: { marginTop: 2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  errorText: { flex: 1 },
  flat: { marginTop: 0 },
  more: { marginTop: 6 },
  listContent: { paddingBottom: SPACE.screenBottom - 12 },
});

export default function MarketScreen() {
  return useWideLayout() ? <DeskMarket /> : <PhoneMarketScreen />;
}
