/** Zapas z projektu (`stock()`): wyszukiwarka, filtry kategorii/typu i lista mojego asortymentu. */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { useCatalogCategories } from '@/features/catalog/api';
import { CategoryPicker } from '@/features/catalog/components/CategoryPicker';
import { mergeCategoryTrees } from '@/features/catalog/logic';
import { useDebounced } from '@/features/catalog/useDebounced';
import { useInventory } from '@/features/stock/api';
import { sellParams } from '@/features/stock/logic';
import { EmptyNotice, LoadError, Loading, MoreButton } from '@/features/stock/StateViews';
import { StockItemCard } from '@/features/stock/StockItemCard';
import type { InventoryItem, ItemKind } from '@/features/stock/types';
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

type KindFilter = '' | ItemKind;

const KIND_OPTIONS: readonly { value: KindFilter; label: string }[] = [
  { value: '', label: 'Wszystko' },
  { value: 'device', label: 'Urządzenia' },
  { value: 'component', label: 'Komponenty' },
];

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
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [group, setGroup] = useState('');
  const [category, setCategory] = useState('');
  const q = useDebounced(search.trim());
  const inventory = useInventory({ kind, group, category, q });
  const categoriesQuery = useCatalogCategories(!settings.offline);
  const [refreshing, setRefreshing] = useState(false);

  const total = inventory.data?.pages[0]?.total;
  const hasFilters = !!(kind || group || category || q);

  const categoryGroups = useMemo(() => {
    const data = categoriesQuery.data;
    if (!data) return [];
    if (kind === 'device') return data.devices;
    if (kind === 'component') return data.components;
    return mergeCategoryTrees(data.devices, data.components);
  }, [categoriesQuery.data, kind]);

  const items = useMemo<InventoryItem[]>(() => {
    if (inventory.isLoading || inventory.isError) return [];
    return (inventory.data?.pages ?? []).flatMap((page) => page.items);
  }, [inventory.isLoading, inventory.isError, inventory.data]);

  const heading = <Heading title="Inventory" />;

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
      await inventory.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  const countText =
    total !== undefined
      ? `${total} ${t(countWord(total, 'pozycja', 'pozycje', 'pozycji'))}`
      : null;

  const header = (
    <View>
      {heading}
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
        keyExtractor={(item) => `item-${item.id}`}
        renderItem={({ item }) => (
          <StockItemCard
            item={item}
            onOpen={() => router.push(`/stock/${item.id}`)}
            onSell={() => router.push({ pathname: '/listing/edit', params: sellParams(item) })}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          inventory.isLoading ? (
            <Loading />
          ) : inventory.isError ? (
            <LoadError error={inventory.error} onRetry={() => void inventory.refetch()} />
          ) : inventory.isSuccess ? (
            <EmptyNotice
              text={
                hasFilters
                  ? 'Brak pasujących pozycji.'
                  : 'Asortyment jest pusty. Dodaj części luzem albo całe urządzenia.'
              }
            />
          ) : undefined
        }
        ListFooterComponent={
          !inventory.isLoading && !inventory.isError && inventory.hasNextPage ? (
            <MoreButton loading={inventory.isFetchingNextPage} onPress={() => void inventory.fetchNextPage()} />
          ) : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (inventory.hasNextPage && !inventory.isFetchingNextPage) void inventory.fetchNextPage();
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
