/**
 * Przebieg skanu: status AI → zdjęcie (wizjer w aplikacji albo galeria) → `identify()` → wyceny → wynik dla sceny.
 * Zdjęcie z wizjera przechodzi prosto do fazy `scanning`, bez powrotu do menu skanera.
 * Zdjęcie z aparatu jest usuwane z telefonu przy nowym skanie i po wyjściu z ekranu.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApi } from '@/api/useApi';
import {
  deletePhoto,
  ensureCameraPermission,
  identify,
  isInAppCameraSupported,
  pickFromGallery,
  takePhoto,
  type CaptureResult,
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
  /** Otwarty wizjer w aplikacji (`CameraCaptureModal`); wynik trafia do `onCameraResult`. */
  | { kind: 'camera' }
  | { kind: 'scanning'; photo: ScanPhoto; demo: boolean }
  | { kind: 'result'; result: ScanResult }
  | { kind: 'scan_error'; view: ScanErrorView; photo: LocalPhoto }
  | { kind: 'capture_error'; view: CaptureErrorView };

export type ScanHistoryEntry = {
  id: string;
  createdAt: string;
  result: ScanResult;
};

const HISTORY_KEY = 'scanner.history.v1';
const MAX_HISTORY = 15;

function isValidHistoryEntry(value: unknown): value is ScanHistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<ScanHistoryEntry>;
  if (typeof entry.id !== 'string' || typeof entry.createdAt !== 'string') return false;
  const r = entry.result;
  if (!r || typeof r !== 'object') return false;
  return (
    typeof r.demo === 'boolean' &&
    typeof r.scanType === 'string' &&
    Array.isArray(r.items) &&
    !!r.photo &&
    typeof r.photo.width === 'number' &&
    typeof r.photo.height === 'number'
  );
}

function parseHistory(raw: string | null): ScanHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryEntry).slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function toHistoryEntry(result: ScanResult): ScanHistoryEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    result: {
      ...result,
      photo: {
        source: {},
        width: result.photo.width,
        height: result.photo.height,
        localUri: null,
      },
    },
  };
}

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
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);
  const controller = useRef<AbortController | null>(null);
  const photoUri = useRef<string | null>(null);
  const demoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(HISTORY_KEY)
      .then((raw) => {
        if (active) setHistory(parseHistory(raw));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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
      const result: ScanResult = {
        demo: false,
        scanType: data.scan_type,
        photo: toScanPhoto(photo),
        summary: data.summary?.trim() || null,
        deviceTitle: deviceTitle(data.device),
        deviceId: data.device?.matched_device_id ?? null,
        items: rankItems(applyPrices(items, prices)),
        expectedItems: rankItems(applyPrices(expectedItems, prices)),
      };
      if (mounted.current) {
        const entry = toHistoryEntry(result);
        setHistory((prev) => {
          const next = [entry, ...prev].slice(0, MAX_HISTORY);
          void AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
      }
      update({ kind: 'result', result });
    },
    [api, dropPhoto, queryClient, settings.serverUrl, status, update],
  );

  /** Zdjęcie gotowe: od razu faza `scanning` (w tym samym renderze znika wizjer). */
  const handleCaptured = useCallback(
    async (captured: CaptureResult) => {
      if (captured.kind !== 'ok') {
        const view = captureErrorView(captured);
        update(view ? { kind: 'capture_error', view } : { kind: 'idle' });
        return;
      }
      photoUri.current = captured.photo.uri;
      await send(captured.photo, scanType);
    },
    [scanType, send, update],
  );

  /** Wynik z `CameraCaptureModal`. */
  const onCameraResult = useCallback(
    (captured: CaptureResult) => {
      void handleCaptured(captured);
    },
    [handleCaptured],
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
      if (source === 'camera' && isInAppCameraSupported()) {
        const permission = await ensureCameraPermission();
        if (permission !== 'granted') {
          await handleCaptured({ kind: 'permission_denied', canAskAgain: permission === 'denied' });
          return;
        }
        update({ kind: 'camera' });
        return;
      }
      const context = { purpose: 'identify', scanType };
      const captured =
        source === 'camera'
          ? await takePhoto({ bucket: 'identification_scans', context })
          : await pickFromGallery({ bucket: 'identification_scans', context });
      await handleCaptured(captured);
    },
    [dropPhoto, handleCaptured, scanType, status, update],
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

  const openHistoryItem = useCallback(
    (entry: ScanHistoryEntry) => {
      dropPhoto();
      update({ kind: 'result', result: entry.result });
    },
    [dropPhoto, update],
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    void AsyncStorage.removeItem(HISTORY_KEY).catch(() => {});
  }, []);

  const cancel = useCallback(() => {
    dropPhoto();
    update({ kind: 'idle' });
  }, [dropPhoto, update]);

  return {
    phase,
    scanType,
    setScanType,
    status,
    history,
    start,
    onCameraResult,
    retry,
    startDemo,
    openHistoryItem,
    clearHistory,
    reset: cancel,
    cancel,
  };
}
