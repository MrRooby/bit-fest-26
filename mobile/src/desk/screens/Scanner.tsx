/**
 * Skaner na PC (atrapa: `scanView()`): tryb (płytka / urządzenie), zdjęcie z dysku,
 * rozpoznanie przez `/api/identification/identify` i historia skanów z bieżącej sesji.
 * Wynik: zdjęcie z ramkami wykrytych części, lista z pewnością, wyceną i linkami do katalogu.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ApiError, describeError } from '@/api/client';
import { useApi } from '@/api/useApi';
import { ScanApiError, fetchComponentPrices, useIdentificationStatusQuery } from '@/features/scanner/api';
import {
  applyPrices,
  componentIds,
  deviceTitle,
  expectedItemsFromIdentification,
  itemsFromIdentification,
  listingParams,
  priceLabel,
  rankItems,
  scanContextFromResult,
  scanErrorView,
  summarize,
} from '@/features/scanner/logic';
import type { ScanItem } from '@/features/scanner/types';
import type { IdentificationResponse, ScanType } from '@/modules/camera';
import { TIMEOUT_IDENTIFY_MS } from '@/modules/camera/config';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDeskState } from '../state';
import { useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import type { IconName } from '../ui/icons';
import { Btn, Empty, Icon, PageHead, SectionTitle, Stats, Tag, Txt } from '../ui/kit';

type Photo = { file: File; url: string; width: number; height: number };
type Found = {
  summary: string | null;
  deviceTitle: string | null;
  deviceId: number | null;
  items: ScanItem[];
  expectedItems: ScanItem[];
};
type Scan = { id: number; mode: ScanType; photo: Photo; at: string; state: 'scanning' | 'done' | 'error'; result?: Found; error?: string };

const MODES: { key: ScanType; icon: IconName; title: string; sub: string }[] = [
  { key: 'pcb', icon: 'chip', title: 'Płytka PCB', sub: 'komponenty na płytce, z ramkami na zdjęciu' },
  { key: 'device', icon: 'device', title: 'Całe urządzenie', sub: 'producent i model, znane części w środku' },
];

/** Historia skanów z bieżącej sesji (do przeładowania strony). */
let sessionScans: Scan[] = [];
let nextId = 1;

function pickFile(onPick: (photo: Photo) => void) {
  if (typeof document === 'undefined') return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    Image.getSize(url, (width, height) => onPick({ file, url, width, height }), () => onPick({ file, url, width: 4, height: 3 }));
  };
  input.click();
}

export function DeskScanner() {
  const c = useDesk();
  const api = useApi();
  const qc = useQueryClient();
  const { settings } = useSettings();
  const status = useIdentificationStatusQuery();
  const [mode, setMode] = useState<ScanType>('pcb');
  const [draft, setDraft] = useState<Photo | null>(null);
  const [scans, setScans] = useState<Scan[]>(sessionScans);
  const [selected, setSelected] = useState<number | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  const patch = useCallback((id: number, changes: Partial<Scan>) => {
    setScans((list) => {
      sessionScans = list.map((s) => (s.id === id ? { ...s, ...changes } : s));
      return sessionScans;
    });
  }, []);

  const shown = scans.find((s) => s.id === selected) ?? null;
  const photo = shown?.photo ?? draft;
  const enabled = status.data?.enabled === true;
  const maxMb = status.data?.max_image_mb ?? 10;
  const busy = shown?.state === 'scanning';

  const choose = () =>
    pickFile((p) => {
      setPickError(null);
      setDraft(p);
      setSelected(null);
    });

  async function scan() {
    if (!draft || !enabled) return;
    if (draft.file.size > maxMb * 1024 * 1024) {
      setPickError(`Zdjęcie przekracza limit ${maxMb} MB.`);
      return;
    }
    setPickError(null);
    const entry: Scan = { id: nextId++, mode, photo: draft, at: new Date().toISOString(), state: 'scanning' };
    sessionScans = [entry, ...sessionScans];
    setScans(sessionScans);
    setSelected(entry.id);
    try {
      const body = new FormData();
      body.append('file', draft.file);
      body.append('scan_type', mode);
      const data = await api<IdentificationResponse>('/api/identification/identify', { method: 'POST', body, timeoutMs: TIMEOUT_IDENTIFY_MS });
      const items = itemsFromIdentification(data);
      const expectedItems = expectedItemsFromIdentification(data);
      const prices = await fetchComponentPrices(qc, api, settings.serverUrl, componentIds(items));
      patch(entry.id, {
        state: 'done',
        result: {
          summary: data.summary?.trim() || null,
          deviceTitle: deviceTitle(data.device),
          deviceId: data.device?.matched_device_id ?? null,
          items: rankItems(applyPrices(items, prices)),
          expectedItems,
        },
      });
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'ai_disabled' || e.status === 404)) void status.refetch();
      patch(entry.id, { state: 'error', error: describeError(e) });
    }
  }

  let notice: string | null = null;
  if (settings.offline) notice = 'Skanowanie wymaga połączenia z serwerem.';
  else if (status.isError) notice = status.error instanceof ScanApiError ? scanErrorView(status.error.apiError)?.text ?? describeError(status.error) : describeError(status.error);
  else if (status.data && !status.data.enabled) notice = 'Rozpoznawanie jest wyłączone na tym serwerze.';

  return (
    <DeskPage>
      <PageHead title="Skanuj" />
      <View style={st.cols}>
        <View style={{ flex: 1, gap: 16 }}>
          <View style={st.modes}>
            {MODES.map((m) => {
              const on = m.key === mode;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setMode(m.key)}
                  style={({ hovered }: { hovered?: boolean }) => [st.mode, { borderColor: on ? c.content : hovered ? c.contentLine : c.line, backgroundColor: on ? c.contentSoft : c.panel }]}>
                  <Icon name={m.icon} size={34} color={on ? c.content : c.muted} />
                  <View style={{ flexShrink: 1 }}>
                    <Txt bold size={18}>{m.title}</Txt>
                    <Txt size={14} color={c.muted}>{m.sub}</Txt>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Shot photo={photo} scan={shown} maxMb={maxMb} onPick={choose} />

          <View style={st.actions}>
            <Btn ghost icon="image" label={draft ? 'Inne zdjęcie' : 'Wybierz zdjęcie'} onPress={choose} style={{ flex: 1 }} />
            <Btn
              icon="scan"
              label={mode === 'pcb' ? 'Skanuj płytkę' : 'Skanuj urządzenie'}
              disabled={!draft || !enabled || busy}
              busy={busy}
              onPress={scan}
              style={{ flex: 1 }}
            />
          </View>
          {notice ? <Txt size={15} color={c.alert}>{notice}</Txt> : null}
          {pickError ? <Txt size={15} color={c.alert}>{pickError}</Txt> : null}

          {shown?.state === 'error' ? <Txt size={15} color={c.alert}>{shown.error}</Txt> : null}
          {shown?.state === 'done' && shown.result ? <Result result={shown.result} mode={shown.mode} /> : null}
        </View>

        <View style={st.side}>
          <SectionTitle title="Historia skanów" />
          {scans.length ? (
            <View style={{ gap: 8 }}>
              {scans.map((s) => (
                <HistoryRow key={s.id} scan={s} on={s.id === selected} onPress={() => setSelected(s.id)} />
              ))}
            </View>
          ) : (
            <Empty text="Brak skanów." />
          )}
        </View>
      </View>
    </DeskPage>
  );
}

/** Pole zdjęcia: pusty wybór pliku albo zdjęcie dopasowane do ramki, z ramkami wykrytych części. */
function Shot({ photo, scan, maxMb, onPick }: { photo: Photo | null; scan: Scan | null; maxMb: number; onPick: () => void }) {
  const c = useDesk();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  const scale = photo ? Math.min(box.width / photo.width, box.height / photo.height) : 0;
  const boxes = scan?.result?.items.filter((i) => i.bbox) ?? [];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Wybierz zdjęcie"
      onPress={onPick}
      onLayout={onLayout}
      style={({ hovered }: { hovered?: boolean }) => [st.shot, { borderColor: hovered ? c.content : c.contentLine, borderStyle: photo ? 'solid' : 'dashed' }]}>
      {photo && scale > 0 ? (
        <View style={{ width: photo.width * scale, height: photo.height * scale }}>
          <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} resizeMode="stretch" accessibilityLabel="Zdjęcie do skanu" />
          {boxes.map((item) => {
            const b = item.bbox!;
            const n = scan!.result!.items.indexOf(item) + 1;
            return (
              <View key={item.key} style={[st.bbox, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, borderColor: c.accent }]}>
                <View style={[st.bboxTag, { backgroundColor: c.accent }]}>
                  <Txt bold size={12} color={c.bg}>{n}</Txt>
                </View>
              </View>
            );
          })}
          {scan?.state === 'scanning' ? (
            <View style={[StyleSheet.absoluteFill, st.scanning, { backgroundColor: c.contentSoft }]}>
              <ActivityIndicator color={c.content} size="large" />
              <Txt bold caps size={16} color={c.text}>Skanowanie…</Txt>
            </View>
          ) : null}
        </View>
      ) : !photo ? (
        <View style={st.empty}>
          <Icon name="camera" size={64} color={c.content} />
          <Txt bold size={20}>Wybierz zdjęcie z dysku</Txt>
          <Txt size={14} color={c.muted}>{`JPG, PNG lub WEBP, do ${maxMb} MB`}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

function Result({ result, mode }: { result: Found; mode: ScanType }) {
  const c = useDesk();
  const router = useRouter();
  const { openDuck } = useDeskState();
  const sack = summarize(result.items);
  const canSell = result.items.length > 0 || result.deviceTitle != null;

  return (
    <View style={{ gap: 14, marginTop: 10 }}>
      <SectionTitle
        title="Wynik"
        right={
          <View style={st.resultActions}>
            <Btn
              ghost
              icon="message"
              label="Zapytaj AI Kaczkę"
              onPress={() =>
                openDuck({
                  label: result.deviceTitle ?? 'Skan PCB',
                  deviceId: result.deviceId,
                  scanContext: scanContextFromResult({ ...result, scanType: mode }),
                })
              }
            />
            {canSell ? <Btn icon="tag" label="Wystaw" onPress={() => router.push({ pathname: '/listing/edit', params: listingParams(result) })} /> : null}
          </View>
        }
      />
      {result.deviceTitle ? (
        <View style={st.device}>
          <Icon name="device" size={24} color={c.content} />
          <Txt bold size={20}>{result.deviceTitle}</Txt>
          {result.deviceId != null ? <Btn ghost icon="catalog" label="W katalogu" href={`/device/${result.deviceId}` as Href} /> : null}
        </View>
      ) : null}
      {result.summary ? <Txt size={16} color={c.muted}>{result.summary}</Txt> : null}
      {result.items.length ? (
        <>
          <Stats
            items={[
              { value: sack.count, label: 'Części' },
              { value: priceLabel(sack.total), label: 'Szacowana wartość' },
              { value: sack.pricedCount, label: 'Z wyceną' },
              { value: sack.unpricedCount, label: 'Bez wyceny' },
            ]}
          />
          <View style={{ gap: 8 }}>
            {result.items.map((item, i) => (
              <ItemRow key={item.key} item={item} n={i + 1} />
            ))}
          </View>
        </>
      ) : (
        <Empty text="Nie rozpoznano części na tym zdjęciu." />
      )}
    </View>
  );
}

function ItemRow({ item, n }: { item: ScanItem; n: number }) {
  const c = useDesk();
  const value = item.unitPrice == null ? null : item.unitPrice * item.quantity;
  return (
    <View style={[st.item, { borderColor: c.line, backgroundColor: c.panel }]}>
      <View style={[st.num, { borderColor: item.bbox ? c.accent : c.line2 }]}>
        <Txt bold size={15} color={item.bbox ? c.accent : c.muted}>{n}</Txt>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt bold size={17} numberOfLines={1}>{item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}</Txt>
        <View style={st.meta}>
          {item.detail ? <Txt size={14} color={c.muted}>{item.detail}</Txt> : null}
          {item.category ? <Tag label={item.category} /> : null}
          {item.origin === 'known' ? <Txt size={14} color={c.muted}>z bazy urządzenia</Txt> : null}
        </View>
      </View>
      {item.confidence != null ? (
        <View style={st.conf}>
          <Txt size={12} caps color={c.muted}>pewność</Txt>
          <Txt bold size={16} color={item.confidence >= 0.7 ? c.good : item.confidence >= 0.4 ? c.text : c.alert}>{`${Math.round(item.confidence * 100)}%`}</Txt>
        </View>
      ) : null}
      <Txt bold size={16} color={value == null ? c.muted : c.accent} style={{ width: 120, textAlign: 'right' }}>{priceLabel(value)}</Txt>
      <View style={st.link}>
        {item.componentId != null ? <Btn ghost icon="catalog" label="Katalog" href={`/component/${item.componentId}` as Href} /> : null}
      </View>
    </View>
  );
}

function HistoryRow({ scan, on, onPress }: { scan: Scan; on: boolean; onPress: () => void }) {
  const c = useDesk();
  const state =
    scan.state === 'scanning' ? 'skanowanie…' : scan.state === 'error' ? 'błąd' : `${summarize(scan.result?.items ?? []).count} części`;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [st.hist, { borderColor: on ? c.content : hovered ? c.contentLine : c.line, backgroundColor: on ? c.contentSoft : c.panel }]}>
      <Image source={{ uri: scan.photo.url }} style={[st.thumb, { backgroundColor: c.bg }]} resizeMode="cover" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt bold size={16} numberOfLines={1}>{scan.result?.deviceTitle ?? (scan.mode === 'pcb' ? 'Płytka PCB' : 'Urządzenie')}</Txt>
        <Txt size={14} color={c.muted}>{formatDate(scan.at, true)}</Txt>
      </View>
      <Txt size={14} color={scan.state === 'error' ? c.alert : c.muted}>{state}</Txt>
    </Pressable>
  );
}

const st = StyleSheet.create({
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  modes: { flexDirection: 'row', gap: 12 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 20, paddingHorizontal: 20, borderWidth: 1 },
  shot: { height: 520, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  empty: { alignItems: 'center', gap: 10 },
  bbox: { position: 'absolute', borderWidth: 2 },
  bboxTag: { position: 'absolute', top: -2, left: -2, minWidth: 20, paddingHorizontal: 4, alignItems: 'center' },
  scanning: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 12 },
  resultActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  device: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1 },
  num: { width: 34, height: 34, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  conf: { alignItems: 'flex-end', width: 80 },
  link: { width: 150, alignItems: 'flex-end' },
  hist: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderWidth: 1 },
  thumb: { width: 72, height: 54 },
});
