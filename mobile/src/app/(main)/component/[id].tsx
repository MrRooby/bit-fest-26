/**
 * Szczegóły komponentu z projektu (`detail()`, GUI.md ekran 4): zdjęcie z podpisem, dane, dokumentacja,
 * urządzenia, „Kto ma”, instrukcje, wycena oraz „Potwierdzam” i „Edytuj”.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Megaphone, MessageCircle, PackagePlus, Pencil, ThumbsUp } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { imageUri, useItemImages } from '@/api/images';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { ItemCard } from '@/ui/ItemCard';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';
import { TrustBadge } from '@/ui/TrustBadge';
import { TRUST_RANK_LABELS } from '@/ui/trust';

import { useComponent, useInstructionsForComponent, useVote } from '@/features/catalog/api';
import { CatalogCard } from '@/features/catalog/components/CatalogCard';
import {
  Actions,
  DetailActionsGrid,
  DetailLine,
  DocsCard,
  PricesCard,
  Section,
  WhoHas,
} from '@/features/catalog/components/DetailParts';
import { HeroImages } from '@/features/catalog/components/HeroImages';
import { ErrorCard, Loading, NotFoundScreen } from '@/features/catalog/components/StateViews';
import { deviceTitle, routeId } from '@/features/catalog/logic';
import { useLocalImages, usePackageReady } from '@/features/offline/api';
import { OfflineDataScreen, ServerOnlyNote } from '@/features/offline/OfflineDataNotice';
import { useInventory } from '@/features/stock/api';
import { stockKeys } from '@/features/stock/logic';
import type { InventoryItem } from '@/features/stock/types';

export default function ComponentScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = routeId(params.id);
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const api = useApi();
  const queryClient = useQueryClient();
  const { settings } = useSettings();
  const component = useComponent(id);
  const images = useItemImages('component', id);
  const localImages = useLocalImages('component', id);
  const ready = usePackageReady('catalog');
  const instructionsReady = usePackageReady('instructions');
  const instructions = useInstructionsForComponent(id);
  const inventory = useInventory();
  const vote = useVote();
  const addStock = useMutation({
    mutationFn: (componentId: number) =>
      api<InventoryItem>('/api/inventory', {
        method: 'POST',
        json: { component_id: componentId, quantity: 1, is_public: false },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stockKeys.all });
      toast.show('Dodano do zapasu.');
    },
    onError: (error) => toast.show(describeError(error), { tone: 'error', raw: true }),
  });

  if (settings.offline && ready !== true) {
    return ready === undefined ? (
      <Screen>
        <Loading />
      </Screen>
    ) : (
      <OfflineDataScreen title="Komponent" name="catalog" />
    );
  }
  if (id === null) return <NotFoundScreen />;

  const c = component.data;
  const isOwned =
    c != null &&
    inventory.data?.pages.some((page) =>
      page.items.some((item) => item.component?.id === c.id && item.quantity > 0),
    );

  function confirm() {
    if (id === null) return;
    vote.mutate(
      { item_type: 'component', item_id: id },
      {
        onSuccess: (result) => toast.show(`${t('Dziękujemy za potwierdzenie. Ranga')}: ${t(TRUST_RANK_LABELS[result.trust_rank])}`),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  return (
    <Screen refreshing={component.isRefetching} onRefresh={() => component.refetch()}>
      {component.isPending ? <Loading /> : null}
      {component.isError ? <ErrorCard error={component.error} onRetry={() => component.refetch()} /> : null}
      {c ? (
        <>
          <Heading title={c.name} raw />
          <HeroImages
            alt={c.name}
            images={
              settings.offline
                ? (localImages.data ?? [])
                : (images.data?.items ?? []).map((img) => ({ ...img, uri: imageUri(settings.serverUrl, img) ?? '' }))
            }
          />
          <TrustBadge rank={c.trust_rank} points={c.trust_points} />
          <Card>
            <DetailLine label="Producent" value={c.manufacturer} />
            <DetailLine label="Oznaczenie" value={c.part_number} />
            <DetailLine label="Kategoria" value={c.category} last />
            <AppText raw={!!c.description} variant="p">
              {c.description || 'Opis czeka na uzupełnienie.'}
            </AppText>
          </Card>

          <Section title="Dokumentacja">
            <DocsCard docs={c.docs} />
          </Section>

          <Section title="Występuje w urządzeniach">
            {c.devices.length === 0 ? <AppText variant="p">Brak powiązanych urządzeń.</AppText> : null}
            {c.devices.map((d) => (
              <CatalogCard
                key={d.id}
                type="device"
                id={d.id}
                title={deviceTitle(d)}
                meta={d.category}
                extra={`${t('Ilość')}: ${d.quantity}`}
                rank={d.trust_rank}
              />
            ))}
          </Section>

          <Section title="Kto ma">
            {settings.offline ? (
              <ServerOnlyNote />
            ) : (
              <>
                {inventory.data ? (
                  <View style={styles.availability}>
                    <Tag label={isOwned ? 'w posiadaniu' : 'brakujące'} tone={isOwned ? 'good' : 'warn'} />
                  </View>
                ) : null}
                <WhoHas type="component" id={c.id} />
              </>
            )}
          </Section>

          <Section title="Instrukcje">
            {instructions.isError ? (
              <ErrorCard error={instructions.error} onRetry={() => instructions.refetch()} />
            ) : null}
            {settings.offline && instructionsReady === false ? (
              <ServerOnlyNote text="Instrukcje nie są pobrane." />
            ) : instructions.data?.items.length === 0 ? (
              <AppText variant="p">Brak powiązanych instrukcji.</AppText>
            ) : null}
            {instructions.data?.items.map((i) => (
              <ItemCard
                key={i.id}
                noImage
                title={i.title}
                meta={i.author.username}
                onPress={() => router.push(`/instruction/${i.id}`)}
              />
            ))}
          </Section>

          <Section title="Wycena / rynek">
            {settings.offline ? <ServerOnlyNote /> : <PricesCard type="component" id={c.id} name={c.name} />}
          </Section>

          <DetailActionsGrid>
            <Button
              label="Dodaj do zapasu"
              icon={PackagePlus}
              variant="primary"
              onPress={() => addStock.mutate(c.id)}
              loading={addStock.isPending}
              disabled={settings.offline}
              style={styles.action}
            />
            <Button
              label="Wystaw ogłoszenie"
              icon={Megaphone}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/listing/edit',
                  params: { type: 'sell', component_id: String(c.id), title: c.name },
                })
              }
              disabled={settings.offline}
              style={styles.action}
            />
          </DetailActionsGrid>
          <Actions>
            <Button
              label="Potwierdzam"
              icon={ThumbsUp}
              variant="secondary"
              onPress={confirm}
              disabled={settings.offline}
              loading={vote.isPending}
              style={styles.action}
            />
            <Button
              label="Edytuj"
              icon={Pencil}
              variant="secondary"
              onPress={() => router.push({ pathname: '/component/edit', params: { id: String(c.id) } })}
              disabled={settings.offline}
              style={styles.action}
            />
          </Actions>
          <Button
            label="Zapytaj AI Kaczkę"
            icon={MessageCircle}
            variant="secondary"
            onPress={() => router.push({ pathname: '/duck-chat', params: { component_id: String(c.id), label: c.name } })}
            disabled={settings.offline}
            style={styles.askDuck}
          />
          {settings.offline ? <ServerOnlyNote text="Potwierdzanie i edycja wymagają połączenia z serwerem." /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  availability: { marginBottom: 6 },
  action: { flex: 1, minWidth: 125 },
  askDuck: { marginBottom: 8 },
});
