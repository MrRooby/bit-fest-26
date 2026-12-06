/** Crafting: instrukcje dopasowane do posiadanego zapasu oraz dodawanie nowej instrukcji. */
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { DeskCrafting } from '@/desk/screens/Crafting';
import { useBuildable } from '@/features/stock/api';
import { BuildableCard } from '@/features/stock/BuildableCard';
import { EmptyNotice, LoadError, Loading, MoreButton } from '@/features/stock/StateViews';
import type { BuildableInstruction } from '@/features/stock/types';
import { useT } from '@/i18n/useT';
import { useWideLayout } from '@/navigation/useWideLayout';
import { useSettings } from '@/settings/SettingsProvider';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

function countWord(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return one;
  const last = n % 10;
  const lastTwo = n % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

function PhoneCraftingScreen() {
  const router = useRouter();
  const t = useT();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const buildable = useBuildable();
  const [refreshing, setRefreshing] = useState(false);

  const total = buildable.data?.pages[0]?.total;
  const items = useMemo<BuildableInstruction[]>(() => {
    if (buildable.isLoading || buildable.isError) return [];
    return (buildable.data?.pages ?? []).flatMap((page) => page.items);
  }, [buildable.isLoading, buildable.isError, buildable.data]);

  const heading = <Heading title="Crafting" />;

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
      await buildable.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  const countText =
    total !== undefined
      ? `${total} ${t(countWord(total, 'instrukcja', 'instrukcje', 'instrukcji'))}`
      : null;

  const header = (
    <View>
      {heading}
      <Button
        label="Nowa instrukcja"
        icon={Plus}
        variant="secondary"
        onPress={() => router.push('/instruction/edit')}
      />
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
        keyExtractor={(item) => `make-${item.instruction_id}`}
        renderItem={({ item }) => (
          <BuildableCard
            item={item}
            onOpen={() => router.push(`/instruction/${item.instruction_id}`)}
            onMissing={() => router.push(`/stock/missing/${item.instruction_id}`)}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          buildable.isLoading ? (
            <Loading />
          ) : buildable.isError ? (
            <LoadError error={buildable.error} onRetry={() => void buildable.refetch()} />
          ) : buildable.isSuccess ? (
            <EmptyNotice text="Żadna instrukcja nie korzysta jeszcze z części z Twojego asortymentu." />
          ) : undefined
        }
        ListFooterComponent={
          !buildable.isLoading && !buildable.isError && buildable.hasNextPage ? (
            <MoreButton loading={buildable.isFetchingNextPage} onPress={() => void buildable.fetchNextPage()} />
          ) : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (buildable.hasNextPage && !buildable.isFetchingNextPage) void buildable.fetchNextPage();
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

export default function CraftingRoute() {
  return useWideLayout() ? <DeskCrafting /> : <PhoneCraftingScreen />;
}
