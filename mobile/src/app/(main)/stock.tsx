/** Zapas z projektu (`stock()`): „Mój zapas” i „Co mogę zrobić” przełączane chipami. */
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { describeError } from '@/api/client';
import { useBuildable, useInventory, useUpdateItem } from '@/features/stock/api';
import { BuildableCard } from '@/features/stock/BuildableCard';
import { EmptyNotice, LoadError, Loading, MoreButton } from '@/features/stock/StateViews';
import { StockItemCard } from '@/features/stock/StockItemCard';
import { useSettings } from '@/settings/SettingsProvider';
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
  { value: 'items', label: 'Mój zapas' },
  { value: 'make', label: 'Co mogę zrobić' },
] as const;

function InventoryList() {
  const router = useRouter();
  const toast = useToast();
  const inventory = useInventory();
  const update = useUpdateItem();
  const items = inventory.data?.pages.flatMap((page) => page.items) ?? [];

  function togglePublic(id: number, value: boolean) {
    update.mutate(
      { id, patch: { is_public: value } },
      {
        onSuccess: () => toast.show(value ? 'Pozycja jest publiczna.' : 'Pozycja jest prywatna.'),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  return (
    <>
      <Button label="Dodaj pozycję" variant="secondary" onPress={() => router.push('/stock/add')} />
      {inventory.isLoading ? <Loading /> : null}
      {inventory.isError ? <LoadError error={inventory.error} onRetry={() => inventory.refetch()} /> : null}
      {inventory.isSuccess && items.length === 0 ? (
        <EmptyNotice text="Zapas jest pusty. Dodaj części luzem albo całe urządzenia." />
      ) : null}
      {items.map((item) => (
        <StockItemCard
          key={item.id}
          item={item}
          onOpen={() => router.push(`/stock/${item.id}`)}
          onTogglePublic={(value) => togglePublic(item.id, value)}
        />
      ))}
      {inventory.hasNextPage ? (
        <MoreButton loading={inventory.isFetchingNextPage} onPress={() => inventory.fetchNextPage()} />
      ) : null}
    </>
  );
}

function BuildableList() {
  const router = useRouter();
  const buildable = useBuildable();
  const items = buildable.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      {buildable.isLoading ? <Loading /> : null}
      {buildable.isError ? <LoadError error={buildable.error} onRetry={() => buildable.refetch()} /> : null}
      {buildable.isSuccess && items.length === 0 ? (
        <EmptyNotice text="Żadna instrukcja nie korzysta jeszcze z części z Twojego zapasu." />
      ) : null}
      {items.map((item) => (
        <BuildableCard
          key={item.instruction_id}
          item={item}
          onOpen={() => router.push(`/instruction/${item.instruction_id}`)}
          onMissing={() => router.push(`/stock/missing/${item.instruction_id}`)}
        />
      ))}
      {buildable.hasNextPage ? (
        <MoreButton loading={buildable.isFetchingNextPage} onPress={() => buildable.fetchNextPage()} />
      ) : null}
    </>
  );
}

function PhoneStockScreen() {
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>('items');
  const inventory = useInventory();
  const buildable = useBuildable();
  const [refreshing, setRefreshing] = useState(false);

  // Spinner tylko przy ręcznym odświeżeniu, nie przy odświeżeniu po zmianie widoczności.
  async function refresh() {
    setRefreshing(true);
    try {
      await (mode === 'items' ? inventory.refetch() : buildable.refetch());
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Screen refreshing={refreshing} onRefresh={settings.offline ? undefined : refresh}>
      {mode === 'items' ? (
        <Heading title="Mój zapas" description="Części luzem i całe urządzenia." />
      ) : (
        <Heading title="Co mogę zrobić" description="Instrukcje według dostępnych części, także z urządzeń." />
      )}
      {settings.offline ? (
        <OfflineNotice />
      ) : (
        <>
          <Chips options={MODES} value={mode} onChange={setMode} />
          {mode === 'items' ? <InventoryList /> : <BuildableList />}
        </>
      )}
    </Screen>
  );
}

export default function StockScreen() {
  return useWideLayout() ? <DeskInventory /> : <PhoneStockScreen />;
}
