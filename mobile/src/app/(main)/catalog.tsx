/**
 * Katalog z projektu (`catalog()`, catalog.png): wyszukiwarka, Komponenty / Urządzenia / Instrukcje,
 * kategoria i minimalna ranga zaufania (tylko komponenty: backend filtruje tylko je), licznik i lista.
 * Parametr `q` z Home wypełnia wyszukiwarkę, `type` wybiera rodzaj listy.
 * W trybie offline lista pochodzi z pobranych paczek (Pobrane dane); bez paczki pokazuje komunikat.
 */
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chips } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { ItemCard } from '@/ui/ItemCard';
import { Screen } from '@/ui/Screen';
import type { TrustRank } from '@/ui/trust';

import {
  useComponentCategories,
  useComponentList,
  useDeviceList,
  useInstructionList,
} from '@/features/catalog/api';
import { CatalogCard } from '@/features/catalog/components/CatalogCard';
import { Dropdown } from '@/features/catalog/components/Dropdown';
import { ErrorCard, Loading, LoadMore } from '@/features/catalog/components/StateViews';
import {
  componentsCountLabel,
  deviceTitle,
  resultsLabel,
  TRUST_FILTER_OPTIONS,
} from '@/features/catalog/logic';
import type { CatalogType } from '@/features/catalog/types';
import { useDebounced } from '@/features/catalog/useDebounced';
import { usePackageReady } from '@/features/offline/api';
import { OfflineDataNotice, ServerOnlyNote } from '@/features/offline/OfflineDataNotice';
import { DeskCatalog } from '@/desk/screens/Catalog';
import { useWideLayout } from '@/navigation/useWideLayout';

const TYPE_OPTIONS: readonly { value: CatalogType; label: string }[] = [
  { value: 'component', label: 'Komponenty' },
  { value: 'device', label: 'Urządzenia' },
  { value: 'instruction', label: 'Instrukcje' },
];

const ADD: Record<CatalogType, { label: string; href: Href }> = {
  component: { label: 'Dodaj komponent', href: '/component/edit' },
  device: { label: 'Dodaj urządzenie', href: '/device/edit' },
  instruction: { label: 'Nowa instrukcja', href: '/instruction/edit' },
};

const ALL = '';

function isCatalogType(value: unknown): value is CatalogType {
  return value === 'component' || value === 'device' || value === 'instruction';
}

function PhoneCatalogScreen() {
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ q?: string; type?: string }>();
  const [type, setType] = useState<CatalogType>(isCatalogType(params.type) ? params.type : 'component');
  const [search, setSearch] = useState(params.q ?? '');
  const [category, setCategory] = useState(ALL);
  const [trust, setTrust] = useState<'' | TrustRank>('');

  // Nowe parametry z Home (lub po usunięciu instrukcji) nadpisują stan ekranu.
  const [seenParams, setSeenParams] = useState({ q: params.q, type: params.type });
  if (seenParams.q !== params.q || seenParams.type !== params.type) {
    setSeenParams({ q: params.q, type: params.type });
    if (seenParams.q !== params.q) setSearch(params.q ?? '');
    if (isCatalogType(params.type)) setType(params.type);
  }

  const q = useDebounced(search.trim());
  const components = useComponentList({ q, category, trust }, type === 'component');
  const categories = useComponentCategories(type === 'component');
  const devices = useDeviceList(q, type === 'device');
  const instructions = useInstructionList(q, type === 'instruction');
  const list = type === 'component' ? components : type === 'device' ? devices : instructions;
  const packageName = type === 'instruction' ? 'instructions' : 'catalog';
  const ready = usePackageReady(packageName);
  const missingPackage = settings.offline && ready !== true;
  const total = list.data?.pages[0]?.total;

  const categoryOptions = [
    { value: ALL, label: 'Wszystkie' },
    ...(categories.data ?? []).map((c) => ({ value: c, label: c, raw: true })),
  ];

  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => list.refetch()}>
      <Heading
        title="Katalog"
        description={type === 'instruction' ? 'Instrukcje napraw i odzysku elektroniki.' : undefined}
      />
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
      <Chips options={TYPE_OPTIONS} value={type} onChange={setType} />
      {missingPackage ? (
        ready === undefined ? <Loading /> : <OfflineDataNotice name={packageName} />
      ) : (
        <>
          {type === 'component' ? (
            <>
              <Dropdown
                label="Kategoria"
                value={category}
                options={categoryOptions}
                onChange={setCategory}
                placeholder={categories.isPending ? 'Wczytywanie…' : undefined}
              />
              <Dropdown label="Ranga zaufania" value={trust} options={TRUST_FILTER_OPTIONS} onChange={setTrust} />
            </>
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

          {list.isPending ? <Loading /> : null}
          {list.isError ? <ErrorCard error={list.error} onRetry={() => list.refetch()} /> : null}

          {type === 'component'
            ? components.data?.pages.flatMap((page) =>
                page.items.map((c) => (
                  <CatalogCard
                    key={c.id}
                    type="component"
                    id={c.id}
                    title={c.name}
                    meta={c.category}
                    extra={[c.part_number, c.manufacturer].filter(Boolean).join(' · ')}
                    rank={c.trust_rank}
                  />
                )),
              )
            : null}
          {type === 'device'
            ? devices.data?.pages.flatMap((page) =>
                page.items.map((d) => (
                  <CatalogCard
                    key={d.id}
                    type="device"
                    id={d.id}
                    title={deviceTitle(d)}
                    meta={d.category}
                    extra={`${d.model} · ${d.manufacturer}`}
                    rank={d.trust_rank}
                  />
                )),
              )
            : null}
          {type === 'instruction'
            ? instructions.data?.pages.flatMap((page) =>
                page.items.map((i) => (
                  <ItemCard
                    key={i.id}
                    noImage
                    title={i.title}
                    meta={[i.author.username, t(componentsCountLabel(i.component_count))].filter(Boolean).join(' · ')}
                    onPress={() => router.push(`/instruction/${i.id}`)}
                  />
                )),
              )
            : null}

          {total === 0 ? (
            <Card notice>
              <AppText>{type === 'instruction' ? 'Brak dostępnych instrukcji.' : 'Brak pasujących wpisów.'}</AppText>
            </Card>
          ) : null}
          {list.hasNextPage ? (
            <LoadMore onPress={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  add: { marginBottom: 4 },
  count: { marginTop: 8 },
});

export default function CatalogScreen() {
  const params = useLocalSearchParams<{ typ?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskCatalog key={params.typ ?? 'u'} initialKind={params.typ === 'komponenty' ? 'components' : 'devices'} /> : <PhoneCatalogScreen />;
}
