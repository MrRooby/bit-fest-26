/** Zapas z projektu (`stock()`): „Mój zapas” i „Co mogę zrobić” przełączane chipami. */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useBuildable, useInventory, useUpdateItem } from '@/features/stock/api';
import { BuildableCard } from '@/features/stock/BuildableCard';
import { EmptyNotice, LoadError, Loading, MoreButton } from '@/features/stock/StateViews';
import { StockItemCard } from '@/features/stock/StockItemCard';
import type { BuildableInstruction, InventoryItem } from '@/features/stock/types';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Chips } from '@/ui/Chip';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';
import { DeskInventory } from '@/desk/screens/Inventory';
import { useWideLayout } from '@/navigation/useWideLayout';

type Mode = 'items' | 'make';

const MODES = [
  { value: 'items', label: 'Mój asortyment' },
  { value: 'make', label: 'Kraftowanie' },
] as const;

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
  const toast = useToast();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>('items');
  const inventory = useInventory();
  const buildable = useBuildable();
  const update = useUpdateItem();
  const [refreshing, setRefreshing] = useState(false);

  const active = mode === 'items' ? inventory : buildable;
  const total = active.data?.pages[0]?.total;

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

  const heading =
    mode === 'items' ? (
      <Heading title="Mój asortyment" description="Części luzem i całe urządzenia." />
    ) : (
      <Heading title="Kraftowanie" description="Instrukcje według dostępnych części, także z urządzeń." />
    );

  if (settings.offline) {
    return (
      <Screen>
        {heading}
        <OfflineNotice />
      </Screen>
    );
  }

  function togglePublic(id: number, value: boolean) {
    update.mutate(
      { id, patch: { is_public: value } },
      {
        onSuccess: () => toast.show(value ? 'Pozycja jest publiczna.' : 'Pozycja jest prywatna.'),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  // Spinner tylko przy ręcznym odświeżeniu, nie przy odświeżeniu po zmianie widoczności.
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
        <Button label="Dodaj pozycję" variant="secondary" onPress={() => router.push('/stock/add')} />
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
              onTogglePublic={(value) => togglePublic(entry.item.id, value)}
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
                  ? 'Asortyment jest pusty. Dodaj części luzem albo całe urządzenia.'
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
