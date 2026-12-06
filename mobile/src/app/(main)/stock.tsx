/** Zapas z projektu (`stock()`): „Mój zapas” i „Co mogę zrobić” przełączane chipami. */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { useCatalogCategories } from '@/features/catalog/api';
import { CategoryPicker } from '@/features/catalog/components/CategoryPicker';
import { mergeCategoryTrees } from '@/features/catalog/logic';
import { useDebounced } from '@/features/catalog/useDebounced';
import { useBuildable, useInventory } from '@/features/stock/api';
import { BuildableCard } from '@/features/stock/BuildableCard';
import { sellParams } from '@/features/stock/logic';
import { EmptyNotice, LoadError, Loading, MoreButton } from '@/features/stock/StateViews';
import { StockItemCard } from '@/features/stock/StockItemCard';
import type { BuildableInstruction, InventoryItem, ItemKind } from '@/features/stock/types';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Chips } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { DeskInventory } from '@/desk/screens/Inventory';
import { useWideLayout } from '@/navigation/useWideLayout';

type Mode = 'items' | 'make';
type KindFilter = '' | ItemKind;

const MODES = [
  { value: 'items', label: 'Inventory' },
  { value: 'make', label: 'Crafting' },
] as const;

const KIND_OPTIONS: readonly { value: KindFilter; label: string }[] = [
  { value: '', label: 'Wszystko' },
  { value: 'device', label: 'Urządzenia' },
  { value: 'component', label: 'Komponenty' },
];

type StockListItem =
  | { kind: 'items'; item: InventoryItem }
  | { kind: 'make'; item: BuildableInstruction };

function countWord(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return one;
  const last = n % 10;
  const lastTwo = n % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

function PhoneStockScreen() {
  const router = useRouter();
  const t = useT();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>('items');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [group, setGroup] = useState('');
  const [category, setCategory] = useState('');
  const q = useDebounced(search.trim());
  const inventory = useInventory({ kind, group, category, q });
  const buildable = useBuildable();
  const categoriesQuery = useCatalogCategories(mode === 'items' && !settings.offline);
  const [refreshing, setRefreshing] = useState(false);

  const active = mode === 'items' ? inventory : buildable;
  const total = active.data?.pages[0]?.total;
  const hasFilters = !!(kind || group || category || q);

  const categoryGroups = useMemo(() => {
    const data = categoriesQuery.data;
    if (!data) return [];
    if (kind === 'device') return data.devices;
    if (kind === 'component') return data.components;
    return mergeCategoryTrees(data.devices, data.components);
  }, [categoriesQuery.data, kind]);

  const items = useMemo<StockListItem[]>(() => {
    if (active.isLoading || active.isError) return [];
    if (mode === 'items') {
      return (inventory.data?.pages ?? []).flatMap((page) =>
        page.items.map((item) => ({ kind: 'items' as const, item })),
      );
    }
    return (buildable.data?.pages ?? []).flatMap((page) =>
      page.items.map((item) => ({ kind: 'make' as const, item })),
    );
  }, [active.isLoading, active.isError, mode, inventory.data, buildable.data]);

  const heading = <Heading title={mode === 'items' ? 'Inventory' : 'Crafting'} />;

  if (settings.offline) {
    return (
      <Screen>
        {heading}
        <OfflineNotice />
      </Screen>
    );
  }

  async function refresh() {
    setRefreshing(true);
    try {
      await active.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  const countText =
    total !== undefined
      ? mode === 'items'
        ? `${total} ${t(countWord(total, 'pozycja', 'pozycje', 'pozycji'))}`
        : `${total} ${t(countWord(total, 'instrukcja', 'instrukcje', 'instrukcji'))}`
      : null;

  const header = (
    <View>
      {heading}
      <Chips options={MODES} value={mode} onChange={setMode} />
      {mode === 'items' ? (
        <>
          <Field
            label="Szukaj w zapasie"
            value={search}
            onChangeText={setSearch}
            placeholder="np. NE555, Lenovo, router…"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
          <Chips
            options={KIND_OPTIONS}
            value={kind}
            onChange={(next) => {
              setKind(next);
              setGroup('');
              setCategory('');
            }}
          />
          <CategoryPicker
            groups={categoryGroups}
            group={group}
            category={category}
            onChange={(next) => {
              setGroup(next.group);
              setCategory(next.category);
            }}
          />
          <Button label="Dodaj pozycję" variant="secondary" onPress={() => router.push('/stock/add')} />
        </>
      ) : null}
      {countText ? (
        <AppText raw variant="small" style={styles.count}>
          {countText}
        </AppText>
      ) : null}
    </View>
  );

  return (
    <Screen fixed>
      <FlatList
        data={items}
        keyExtractor={(entry) =>
          entry.kind === 'items' ? `item-${entry.item.id}` : `make-${entry.item.instruction_id}`
        }
        renderItem={({ item: entry }) =>
          entry.kind === 'items' ? (
            <StockItemCard
              item={entry.item}
              onOpen={() => router.push(`/stock/${entry.item.id}`)}
              onSell={() => router.push({ pathname: '/listing/edit', params: sellParams(entry.item) })}
            />
          ) : (
            <BuildableCard
              item={entry.item}
              onOpen={() => router.push(`/instruction/${entry.item.instruction_id}`)}
              onMissing={() => router.push(`/stock/missing/${entry.item.instruction_id}`)}
            />
          )
        }
        ListHeaderComponent={header}
        ListEmptyComponent={
          active.isLoading ? (
            <Loading />
          ) : active.isError ? (
            <LoadError error={active.error} onRetry={() => void active.refetch()} />
          ) : active.isSuccess ? (
            <EmptyNotice
              text={
                mode === 'items'
                  ? hasFilters
                    ? 'Brak pasujących pozycji.'
                    : 'Asortyment jest pusty. Dodaj części luzem albo całe urządzenia.'
                  : 'Żadna instrukcja nie korzysta jeszcze z części z Twojego asortymentu.'
              }
            />
          ) : undefined
        }
        ListFooterComponent={
          !active.isLoading && !active.isError && active.hasNextPage ? (
            <MoreButton loading={active.isFetchingNextPage} onPress={() => void active.fetchNextPage()} />
          ) : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (active.hasNextPage && !active.isFetchingNextPage) void active.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  count: { marginTop: 8 },
  listContent: { paddingBottom: SPACE.screenBottom - 12 },
});

export default function StockScreen() {
  return useWideLayout() ? <DeskInventory /> : <PhoneStockScreen />;
}
