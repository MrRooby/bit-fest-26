/**
 * Szczegóły urządzenia z projektu (`detail()`, GUI.md ekran 5): zdjęcie z podpisem, dane, nazwy handlowe,
 * EAN, dokumentacja, „Co jest w środku”, „Kto ma”, wycena oraz „Potwierdzam” i „Edytuj”.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Megaphone, MessageCircle, PackagePlus, Pencil, ThumbsUp } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { describeError } from '@/api/client';
import { imageUri, useItemImages } from '@/api/images';
import { useApi } from '@/api/useApi';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';
import { TrustBadge } from '@/ui/TrustBadge';
import { TRUST_RANK_LABELS } from '@/ui/trust';

import { useDevice, useVote } from '@/features/catalog/api';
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
import { stockKeys } from '@/features/stock/logic';
import type { InventoryItem } from '@/features/stock/types';

export default function DeviceScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = routeId(params.id);
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const api = useApi();
  const queryClient = useQueryClient();
  const { settings } = useSettings();
  const device = useDevice(id);
  const images = useItemImages('device', id);
  const localImages = useLocalImages('device', id);
  const ready = usePackageReady('catalog');
  const vote = useVote();
  const addStock = useMutation({
    mutationFn: (deviceId: number) =>
      api<InventoryItem>('/api/inventory', {
        method: 'POST',
        json: { device_id: deviceId, quantity: 1, is_public: false },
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
      <OfflineDataScreen title="Urządzenie" name="catalog" />
    );
  }
  if (id === null) return <NotFoundScreen />;

  const d = device.data;

  function confirm() {
    if (id === null) return;
    vote.mutate(
      { item_type: 'device', item_id: id },
      {
        onSuccess: (result) =>
          toast.show(`${t('Dziękujemy za potwierdzenie. Ranga')}: ${t(TRUST_RANK_LABELS[result.trust_rank])}`),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  return (
    <Screen refreshing={device.isRefetching} onRefresh={() => device.refetch()}>
      {device.isPending ? <Loading /> : null}
      {device.isError ? <ErrorCard error={device.error} onRetry={() => device.refetch()} /> : null}
      {d ? (
        <>
          <Heading title={deviceTitle(d)} raw />
          <HeroImages
            alt={deviceTitle(d)}
            images={
              settings.offline
                ? (localImages.data ?? [])
                : (images.data?.items ?? []).map((img) => ({ ...img, uri: imageUri(settings.serverUrl, img) ?? '' }))
            }
          />
          <TrustBadge rank={d.trust_rank} points={d.trust_points} />
          <Card>
            <DetailLine label="Producent" value={d.manufacturer} />
            <DetailLine label="Model" value={d.model} />
            <DetailLine label="Nazwy handlowe" value={d.trade_names.map((n) => n.trade_name).join(', ')} />
            <DetailLine label="Kody EAN" value={d.eans.map((e) => e.ean).join(', ')} />
            <DetailLine label="Kategoria" value={d.category} last />
            <AppText raw={!!d.description} variant="p">
              {d.description || 'Opis czeka na uzupełnienie.'}
            </AppText>
          </Card>

          <Section title="Dokumentacja">
            <DocsCard docs={d.docs} />
          </Section>

          <Section title="Co jest w środku">
            {d.components.length === 0 ? <AppText variant="p">Lista komponentów jest pusta.</AppText> : null}
            {d.components.map((c) => (
              <CatalogCard
                key={c.id}
                type="component"
                id={c.id}
                title={c.name}
                meta={c.category}
                extra={`${c.part_number} · ${t('Ilość')}: ${c.quantity}`}
                rank={c.trust_rank}
              />
            ))}
          </Section>

          <Section title="Kto ma">
            {settings.offline ? <ServerOnlyNote /> : <WhoHas type="device" id={d.id} />}
          </Section>

          <Section title="Wycena">
            {settings.offline ? <ServerOnlyNote /> : <PricesCard type="device" id={d.id} name={deviceTitle(d)} />}
          </Section>

          <DetailActionsGrid>
            <Button
              label="Dodaj do zapasu"
              icon={PackagePlus}
              variant="primary"
              onPress={() => addStock.mutate(d.id)}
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
                  params: { type: 'sell', device_id: String(d.id), title: deviceTitle(d) },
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
              onPress={() => router.push({ pathname: '/device/edit', params: { id: String(d.id) } })}
              disabled={settings.offline}
              style={styles.action}
            />
          </Actions>
          <Button
            label="Zapytaj AI Kaczkę"
            icon={MessageCircle}
            variant="secondary"
            onPress={() => router.push({ pathname: '/duck-chat', params: { device_id: String(d.id), label: deviceTitle(d) } })}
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
  action: { flex: 1, minWidth: 125 },
  askDuck: { marginBottom: 8 },
});
