/**
 * Katalog z projektu (`catalog()`, catalog.png): wyszukiwarka, Komponenty / Urządzenia / Instrukcje,
 * kategoria i minimalna ranga zaufania (tylko komponenty: backend filtruje tylko je), licznik i lista.
 * Parametr `q` z Home wypełnia wyszukiwarkę, `type` wybiera rodzaj listy.
 * W trybie offline lista pochodzi z pobranych paczek (Pobrane dane); bez paczki pokazuje komunikat.
 */
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chips } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { ItemCard } from '@/ui/ItemCard';
import { Screen } from '@/ui/Screen';

import {
  useCatalogCategories,
  useComponentList,
  useDeviceList,
  useInstructionList,
} from '@/features/catalog/api';
import { CatalogCard } from '@/features/catalog/components/CatalogCard';
import { CategoryPicker } from '@/features/catalog/components/CategoryPicker';
import { ErrorCard, Loading, LoadMore } from '@/features/catalog/components/StateViews';
import {
  componentsCountLabel,
  deviceTitle,
  resultsLabel,
} from '@/features/catalog/logic';
import type { CatalogType, ComponentOut, DeviceOut, InstructionSummary } from '@/features/catalog/types';
import { useDebounced } from '@/features/catalog/useDebounced';
import { usePackageReady } from '@/features/offline/api';
import { OfflineDataNotice, ServerOnlyNote } from '@/features/offline/OfflineDataNotice';
import { DeskCatalog } from '@/desk/screens/Catalog';
import { useWideLayout } from '@/navigation/useWideLayout';

const TYPE_OPTIONS: readonly { value: CatalogType; label: string }[] = [
  { value: 'device', label: 'Urządzenia' },
  { value: 'component', label: 'Komponenty' },
  { value: 'instruction', label: 'Instrukcje' },
];

const ADD: Record<CatalogType, { label: string; href: Href }> = {
  component: { label: 'Dodaj komponent', href: '/component/edit' },
  device: { label: 'Dodaj urządzenie', href: '/device/edit' },
  instruction: { label: 'Nowa instrukcja', href: '/instruction/edit' },
};

const ALL = '';

type CatalogListItem =
  | { kind: 'component'; item: ComponentOut }
  | { kind: 'device'; item: DeviceOut }
  | { kind: 'instruction'; item: InstructionSummary };

function isCatalogType(value: unknown): value is CatalogType {
  return value === 'component' || value === 'device' || value === 'instruction';
}

function PhoneCatalogScreen() {
  const router = useRouter();
  const t = useT();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ q?: string; type?: string }>();
  const [type, setType] = useState<CatalogType>(isCatalogType(params.type) ? params.type : 'device');
  const [search, setSearch] = useState(params.q ?? '');
  const [group, setGroup] = useState(ALL);
  const [category, setCategory] = useState(ALL);

  // Nowe parametry z Home (lub po usunięciu instrukcji) nadpisują stan ekranu.
  const [seenParams, setSeenParams] = useState({ q: params.q, type: params.type });
  if (seenParams.q !== params.q || seenParams.type !== params.type) {
    setSeenParams({ q: params.q, type: params.type });
    if (seenParams.q !== params.q) setSearch(params.q ?? '');
    if (isCatalogType(params.type)) {
      setType(params.type);
      setGroup(ALL);
      setCategory(ALL);
    }
  }

  const q = useDebounced(search.trim());
  const components = useComponentList({ q, group, category, trust: '' }, type === 'component');
  const devices = useDeviceList({ q, group, category, trust: '' }, type === 'device');
  const instructions = useInstructionList(q, type === 'instruction');
  const categoriesQuery = useCatalogCategories(!settings.offline || type !== 'instruction');
  const list = type === 'component' ? components : type === 'device' ? devices : instructions;
  const packageName = type === 'instruction' ? 'instructions' : 'catalog';
  const ready = usePackageReady(packageName);
  const missingPackage = settings.offline && ready !== true;
  const total = list.data?.pages[0]?.total;

  const categoryGroups =
    type === 'device'
      ? (categoriesQuery.data?.devices ?? [])
      : type === 'component'
        ? (categoriesQuery.data?.components ?? [])
        : [];

  const items = useMemo<CatalogListItem[]>(() => {
    if (missingPackage || list.isPending || list.isError) return [];
    if (type === 'component') {
      return (components.data?.pages ?? []).flatMap((page) =>
        page.items.map((item) => ({ kind: 'component' as const, item })),
      );
    }
    if (type === 'device') {
      return (devices.data?.pages ?? []).flatMap((page) =>
        page.items.map((item) => ({ kind: 'device' as const, item })),
      );
    }
    return (instructions.data?.pages ?? []).flatMap((page) =>
      page.items.map((item) => ({ kind: 'instruction' as const, item })),
    );
  }, [missingPackage, list.isPending, list.isError, type, components.data, devices.data, instructions.data]);

  const header = (
    <View>
      <Heading title="Katalog" />
      <Field
        label={type === 'instruction' ? 'Szukaj instrukcji' : 'Szukaj w katalogu'}
        value={search}
        onChangeText={setSearch}
        placeholder={type === 'instruction' ? 'Tytuł instrukcji' : 'np. NE555, Lenovo, 019233…'}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={t('Szukaj w katalogu')}
      />
      <Chips
        options={TYPE_OPTIONS}
        value={type}
        onChange={(next) => {
          setType(next);
          setGroup(ALL);
          setCategory(ALL);
        }}
      />
      {!missingPackage ? (
        <>
          {type !== 'instruction' ? (
            <CategoryPicker
              groups={categoryGroups}
              group={group}
              category={category}
              onChange={(next) => {
                setGroup(next.group);
                setCategory(next.category);
              }}
            />
          ) : null}
          <Button
            label={ADD[type].label}
            icon={Plus}
            variant="secondary"
            onPress={() => router.push(ADD[type].href)}
            disabled={settings.offline}
            style={styles.add}
          />
          {settings.offline ? <ServerOnlyNote text="Dodawanie wymaga połączenia z serwerem." /> : null}
          {total !== undefined ? (
            <AppText raw variant="small" style={styles.count}>
              {`${t(resultsLabel(total))} · ${t(settings.offline ? 'pobrane dane' : 'baza serwera')}`}
            </AppText>
          ) : null}
        </>
      ) : null}
    </View>
  );

  return (
    <Screen fixed>
      <FlatList
        data={items}
        keyExtractor={(entry) => `${entry.kind}-${entry.item.id}`}
        renderItem={({ item: entry }) => {
          if (entry.kind === 'component') {
            const c = entry.item;
            return (
              <CatalogCard
                type="component"
                id={c.id}
                title={c.name}
                meta={c.category}
                extra={[c.part_number, c.manufacturer].filter(Boolean).join(' · ')}
                rank={c.trust_rank}
                category={c.category}
                medianPrice={c.median_price}
                hasFreeListing={c.has_free_listing}
                activeListingType={c.active_listing_type}
              />
            );
          }
          if (entry.kind === 'device') {
            const d = entry.item;
            return (
              <CatalogCard
                type="device"
                id={d.id}
                title={deviceTitle(d)}
                meta={d.category}
                extra={`${d.model} · ${d.manufacturer}`}
                rank={d.trust_rank}
                category={d.category}
                medianPrice={d.median_price}
                hasFreeListing={d.has_free_listing}
                activeListingType={d.active_listing_type}
              />
            );
          }
          const i = entry.item;
          return (
            <ItemCard
              noImage
              title={i.title}
              meta={[i.author.username, t(componentsCountLabel(i.component_count))].filter(Boolean).join(' · ')}
              onPress={() => router.push(`/instruction/${i.id}`)}
            />
          );
        }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          missingPackage ? (
            ready === undefined ? (
              <Loading />
            ) : (
              <OfflineDataNotice name={packageName} />
            )
          ) : list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorCard error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <Card notice>
              <AppText>{type === 'instruction' ? 'Brak dostępnych instrukcji.' : 'Brak pasujących wpisów.'}</AppText>
            </Card>
          )
        }
        ListFooterComponent={
          !missingPackage && !list.isPending && !list.isError && list.hasNextPage ? (
            <LoadMore onPress={() => void list.fetchNextPage()} loading={list.isFetchingNextPage} />
          ) : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!missingPackage && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        refreshControl={
          missingPackage ? undefined : (
            <RefreshControl
              refreshing={list.isRefetching && !list.isFetchingNextPage}
              onRefresh={() => {
                void list.refetch();
              }}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.panel}
            />
          )
        }
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  add: { marginBottom: 4 },
  count: { marginTop: 8 },
  listContent: { paddingBottom: SPACE.screenBottom - 12 },
});

export default function CatalogScreen() {
  const params = useLocalSearchParams<{ typ?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskCatalog key={params.typ ?? 'u'} initialKind={params.typ === 'komponenty' ? 'components' : 'devices'} /> : <PhoneCatalogScreen />;
}
