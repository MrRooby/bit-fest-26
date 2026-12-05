/**
 * Przebieg skanu: status AI → zdjęcie (aparat albo galeria) → `identify()` → wyceny → wynik dla sceny.
 * Zdjęcie z aparatu jest usuwane z telefonu przy nowym skanie i po wyjściu z ekranu.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApi } from '@/api/useApi';
import {
  deletePhoto,
  identify,
  pickFromGallery,
  takePhoto,
  type LocalPhoto,
  type ScanType,
} from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';

import { fetchComponentPrices, useIdentificationStatusQuery } from './api';
import { demoResult } from './demo';
import {
  applyPrices,
  captureErrorView,
  componentIds,
  deviceTitle,
  expectedItemsFromIdentification,
  itemsFromIdentification,
  rankItems,
  scanErrorView,
  type CaptureErrorView,
  type ScanErrorView,
} from './logic';
import type { ScanPhoto, ScanResult } from './types';

export type ScannerPhase =
  | { kind: 'idle' }
  | { kind: 'capturing' }
  | { kind: 'scanning'; photo: ScanPhoto; demo: boolean }
  | { kind: 'result'; result: ScanResult }
  | { kind: 'scan_error'; view: ScanErrorView; photo: LocalPhoto }
  | { kind: 'capture_error'; view: CaptureErrorView };

function toScanPhoto(photo: LocalPhoto): ScanPhoto {
  return { source: { uri: photo.uri }, width: photo.width, height: photo.height, localUri: photo.uri };
}

export function useScanner() {
  const { settings } = useSettings();
  const api = useApi();
  const queryClient = useQueryClient();
  const status = useIdentificationStatusQuery();
  const [phase, setPhase] = useState<ScannerPhase>({ kind: 'idle' });
  const [scanType, setScanType] = useState<ScanType>('pcb');
  const controller = useRef<AbortController | null>(null);
  const photoUri = useRef<string | null>(null);
  const demoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  /** Przerywa bieżący skan (zapytanie albo przykład) i usuwa jego zdjęcie. */
  const dropPhoto = useCallback(() => {
    controller.current?.abort();
    if (demoTimer.current) clearTimeout(demoTimer.current);
    demoTimer.current = null;
    if (photoUri.current) deletePhoto(photoUri.current);
    photoUri.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dropPhoto();
    };
  }, [dropPhoto]);

  const update = useCallback((next: ScannerPhase) => {
    if (mounted.current) setPhase(next);
  }, []);

  const send = useCallback(
    async (photo: LocalPhoto, type: ScanType) => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      update({ kind: 'scanning', photo: toScanPhoto(photo), demo: false });

      const response = await identify(photo, type, { signal: c.signal });
      if (c.signal.aborted) return;
      if (!response.ok) {
        const view = scanErrorView(response.error);
        if (view?.disabled) void status.refetch();
        if (!view) {
          dropPhoto();
          update({ kind: 'idle' });
        } else update({ kind: 'scan_error', view, photo });
        return;
      }

      const data = response.data;
      const items = itemsFromIdentification(data);
      const expectedItems = expectedItemsFromIdentification(data);
      const prices = await fetchComponentPrices(
        queryClient,
        api,
        settings.serverUrl,
        componentIds([...items, ...expectedItems]),
      );
      if (c.signal.aborted) return;
      update({
        kind: 'result',
        result: {
          demo: false,
          scanType: data.scan_type,
          photo: toScanPhoto(photo),
          summary: data.summary?.trim() || null,
          deviceTitle: deviceTitle(data.device),
          deviceId: data.device?.matched_device_id ?? null,
          items: rankItems(applyPrices(items, prices)),
          expectedItems: rankItems(applyPrices(expectedItems, prices)),
        },
      });
    },
    [api, dropPhoto, queryClient, settings.serverUrl, status, update],
  );

  const start = useCallback(
    async (source: 'camera' | 'gallery') => {
      dropPhoto();
      update({ kind: 'capturing' });
      // Status przed każdym skanem: moduł AI mógł zostać wyłączony.
      const fresh = await status.refetch();
      if (!fresh.data?.enabled) {
        update({ kind: 'idle' });
        return;
      }
      const context = { purpose: 'identify', scanType };
      const captured =
        source === 'camera'
          ? await takePhoto({ bucket: 'identification_scans', context })
          : await pickFromGallery({ bucket: 'identification_scans', context });
      if (captured.kind !== 'ok') {
        const view = captureErrorView(captured);
        update(view ? { kind: 'capture_error', view } : { kind: 'idle' });
        return;
      }
      photoUri.current = captured.photo.uri;
      await send(captured.photo, scanType);
    },
    [dropPhoto, scanType, send, status, update],
  );

  const retry = useCallback(() => {
    if (phase.kind === 'scan_error') void send(phase.photo, scanType);
  }, [phase, scanType, send]);

  /** Przykład: krótkie „skanowanie” jak w wersji webowej, potem gotowe dane lokalne. */
  const startDemo = useCallback(() => {
    dropPhoto();
    const result = demoResult();
    update({ kind: 'scanning', photo: result.photo, demo: true });
    demoTimer.current = setTimeout(() => update({ kind: 'result', result }), 1400);
  }, [dropPhoto, update]);

  const cancel = useCallback(() => {
    dropPhoto();
    update({ kind: 'idle' });
  }, [dropPhoto, update]);

  return { phase, scanType, setScanType, status, start, retry, startDemo, reset: cancel, cancel };
}
