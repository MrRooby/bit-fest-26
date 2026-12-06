/**
 * Akt 7: podsumowanie we wnętrzu worka. Liczba części, łączna szacowana wartość (tylko wycenione),
 * lista części i wielki przycisk „Utwórz ogłoszenie” do formularza z wypełnionymi danymi.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { ChevronRight, Megaphone, MessageCircle, PackagePlus, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { setPendingScanContext } from '@/features/assistant/scanContextStore';
import { formatPrice } from '@/features/market/logic';
import { stockKeys } from '@/features/stock/logic';
import { openDocUrl } from '@/modules/docs/openDocUrl';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';

import { itemValue, listingParams, priceLabel, scanContextFromResult, summarize, verificationMeta } from '../logic';
import type { ScanItem, ScanResult } from '../types';
import { PartThumb } from './PartThumb';

/** Licznik wartości 0 → cel w ok. 0,9 s (bez animacji przy ograniczonym ruchu). */
function useCountUp(target: number, animate: boolean): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!animate) return;
    const steps = 24;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setValue(step >= steps ? target : Math.round((target * step) / steps));
      if (step >= steps) clearInterval(timer);
    }, 900 / steps);
    return () => clearInterval(timer);
  }, [animate, target]);
  return animate ? value : target;
}

function ItemRow({
  item,
  result,
  onOpen,
  onOpenDoc,
  onOpenCandidate,
}: {
  item: ScanItem;
  result: ScanResult;
  onOpen?: () => void;
  onOpenDoc: (url: string) => void;
  onOpenCandidate: (id: number) => void;
}) {
  const { colors } = useAppTheme();
  const value = itemValue(item);
  const verMeta = verificationMeta(item.verification);
  const candidates = item.verification === 'candidate' ? item.candidates ?? [] : [];
  const hasActions = Boolean(item.docUrl || item.smdLookupUrl || candidates.length > 0);

  const mainRow = (
    <>
      <PartThumb item={item} photo={result.demo || result.photo.localUri == null ? null : result.photo} width={46} height={34} />
      <View style={styles.rowText}>
        <AppText raw numberOfLines={2} style={styles.rowName}>
          {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
        </AppText>
        {item.detail ? (
          <AppText raw variant="small" numberOfLines={1}>
            {item.detail}
          </AppText>
        ) : null}
        {item.origin === 'known' ? (
          <AppText variant="small" numberOfLines={1}>
            z bazy urządzenia
          </AppText>
        ) : null}
        {verMeta ? <Tag label={verMeta.label} tone={verMeta.tone} /> : null}
        {item.functionDescription ? (
          <AppText raw variant="small" numberOfLines={2} style={styles.rowNote}>
            {item.functionDescription}
          </AppText>
        ) : null}
        {item.reusabilityNote ? (
          <AppText raw variant="small" color={colors.green} numberOfLines={2} style={styles.rowNote}>
            {item.reusabilityNote}
          </AppText>
        ) : null}
      </View>
      <AppText bold color={value == null ? colors.muted : colors.accent} style={styles.rowPrice}>
        {priceLabel(value)}
      </AppText>
      {onOpen ? <ChevronRight size={14} color={colors.accent} /> : null}
    </>
  );

  return (
    <View style={[styles.rowCard, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      {onOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.name}
          onPress={onOpen}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}
        >
          {mainRow}
        </Pressable>
      ) : (
        <View style={styles.row}>{mainRow}</View>
      )}
      {hasActions ? (
        <View style={[styles.rowChips, { borderTopColor: colors.line }]}>
          {item.docUrl ? <Chip label="Datasheet ↗" raw onPress={() => onOpenDoc(item.docUrl!)} /> : null}
          {item.smdLookupUrl ? <Chip label="SMD ↗" raw onPress={() => onOpenDoc(item.smdLookupUrl!)} /> : null}
          {candidates.map((c) => (
            <Chip
              key={c.id}
              label={c.part_number ? `${c.part_number} · ${c.name}` : c.name}
              raw
              onPress={() => onOpenCandidate(c.id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

type Props = { result: ScanResult; onNewScan: () => void };

export function ScanSummary({ result, onNewScan }: Props) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const api = useApi();
  const queryClient = useQueryClient();
  const reduced = useReducedMotion();
  const sack = summarize(result.items);
  const shownTotal = useCountUp(sack.total ?? 0, !reduced);
  const empty = result.items.length === 0;
  const expectedItems = result.expectedItems ?? [];
  const canAddStock = !result.demo && (result.deviceId != null || result.items.some((i) => i.componentId != null));

  const addStock = useMutation({
    mutationFn: async () => {
      if (result.deviceId != null) {
        await api('/api/inventory', {
          method: 'POST',
          json: { device_id: result.deviceId, quantity: 1, is_public: false },
        });
        return;
      }
      const componentIds = [...new Set(result.items.map((i) => i.componentId).filter((id): id is number => id != null))];
      for (const component_id of componentIds) {
        await api('/api/inventory', {
          method: 'POST',
          json: { component_id, quantity: 1, is_public: false },
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: stockKeys.all });
      toast.show('Dodano do asortymentu.');
    },
    onError: (error) => {
      toast.show(describeError(error), { tone: 'error', raw: true });
    },
  });

  function createListing() {
    if (result.demo) {
      toast.show('To tylko przykład. Zrób zdjęcie swoich części, żeby utworzyć ogłoszenie.');
      return;
    }
    router.push({ pathname: '/listing/edit', params: listingParams(result) });
  }

  async function openDoc(url: string) {
    const res = await openDocUrl(url);
    if (res !== 'opened') toast.show('Nie udało się otworzyć linku.');
  }

  function openComponent(id: number) {
    router.push(`/component/${id}` as Href);
  }

  function askDuck() {
    const label = result.deviceTitle ?? (result.scanType === 'device' ? 'Skan urządzenia' : 'Skan PCB');
    setPendingScanContext({
      label,
      deviceId: result.deviceId ?? null,
      scanContext: scanContextFromResult(result),
    });
    router.push({
      pathname: '/duck-chat',
      params: {
        label,
        from_scan: '1',
        ...(result.deviceId != null ? { device_id: String(result.deviceId) } : {}),
      },
    });
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View style={[styles.box, { borderColor: colors.accent, backgroundColor: colors.panel }]}>
        <AppText variant="eyebrow">{result.demo ? 'Przykład / bez analizy AI' : 'Wnętrze worka / wycena zakończona'}</AppText>
        {result.demo ? <Tag label="Przykład" tone="warn" /> : null}
        <AppText variant="h1" accessibilityRole="header" style={styles.title}>
          Podsumowanie Twojego worka
        </AppText>
        {result.deviceTitle ? (
          <AppText raw bold color={colors.accent}>
            {result.deviceTitle}
          </AppText>
        ) : null}
        {result.demo ? (
          <AppText variant="p">
            To przykładowe zdjęcie z danymi zapisanymi w aplikacji. Ceny są przykładowe i nie pochodzą z bazy.
          </AppText>
        ) : result.summary ? (
          <AppText variant="p" raw>
            {result.summary}
          </AppText>
        ) : null}

        {empty ? (
          <AppText variant="p">
            Kaczka nie rozpoznała części na tym zdjęciu. Zrób zdjęcie z bliska, w dobrym świetle.
          </AppText>
        ) : (
          <>
            <View style={styles.stats}>
              <View style={[styles.stat, { borderColor: colors.line, backgroundColor: colors.bg }]}>
                <AppText variant="small" style={styles.statLabel}>
                  Części w worku
                </AppText>
                <AppText raw bold color={colors.green} style={styles.statValue}>
                  {String(sack.count)}
                </AppText>
              </View>
              <View style={[styles.stat, { borderColor: colors.line, backgroundColor: colors.bg }]}>
                <AppText variant="small" style={styles.statLabel}>
                  Łączna szacowana wartość
                </AppText>
                {sack.total == null ? (
                  <AppText bold color={colors.muted} style={styles.statNone}>
                    brak wyceny
                  </AppText>
                ) : (
                  <AppText raw bold color={colors.accent} style={styles.statValue}>
                    {`~${formatPrice(shownTotal)}`}
                  </AppText>
                )}
              </View>
            </View>
            {sack.unpricedCount > 0 ? (
              <AppText variant="small" style={styles.note}>
                {`Bez wyceny: ${sack.unpricedCount} z ${result.items.length}. Wartość liczona tylko z wycenionych części.`}
              </AppText>
            ) : null}

            <View style={styles.list}>
              {result.items.map((item) => (
                <ItemRow
                  key={item.key}
                  item={item}
                  result={result}
                  onOpen={!result.demo && item.componentId != null ? () => openComponent(item.componentId!) : undefined}
                  onOpenDoc={(url) => void openDoc(url)}
                  onOpenCandidate={openComponent}
                />
              ))}
            </View>
          </>
        )}

        {expectedItems.length > 0 ? (
          <View style={styles.expectedSection}>
            <AppText variant="h2" accessibilityRole="header" style={styles.expectedTitle}>
              Spodziewane w tym urządzeniu
            </AppText>
            <View style={styles.list}>
              {expectedItems.map((item) => (
                <ItemRow
                  key={item.key}
                  item={item}
                  result={result}
                  onOpen={!result.demo && item.componentId != null ? () => openComponent(item.componentId!) : undefined}
                  onOpenDoc={(url) => void openDoc(url)}
                  onOpenCandidate={openComponent}
                />
              ))}
            </View>
          </View>
        ) : null}

        {!empty ? <Button label="Utwórz ogłoszenie" icon={Megaphone} large onPress={createListing} style={styles.cta} /> : null}
        {canAddStock ? (
          <Button
            label="Dodaj do asortymentu"
            icon={PackagePlus}
            variant="secondary"
            loading={addStock.isPending}
            onPress={() => addStock.mutate()}
            style={styles.again}
          />
        ) : null}
        {!result.demo ? (
          <Button label="Zapytaj AI Kaczkę" icon={MessageCircle} variant="secondary" onPress={askDuck} style={styles.again} />
        ) : null}
        <Button label="Nowy skan" icon={RotateCcw} variant="secondary" onPress={onNewScan} style={styles.again} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 14, paddingTop: 22, flexGrow: 1, justifyContent: 'center' },
  box: { borderWidth: 1, padding: 16 },
  title: { marginBottom: 6 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stat: { flex: 1, borderWidth: 1, padding: 10 },
  statLabel: { textTransform: 'uppercase' },
  statValue: { fontSize: 24, lineHeight: 32, marginTop: 4 },
  statNone: { fontSize: 13, marginTop: 10 },
  note: { marginTop: 8 },
  list: { gap: 6, marginTop: 14 },
  rowCard: { borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6 },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 11, lineHeight: 15 },
  rowNote: { marginTop: 3 },
  rowPrice: { fontSize: 11 },
  rowChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, borderTopWidth: 1, padding: 6 },
  expectedSection: { marginTop: 16 },
  expectedTitle: { marginBottom: 2 },
  cta: { marginTop: 18, minHeight: 60 },
  again: { marginTop: 10 },
});
