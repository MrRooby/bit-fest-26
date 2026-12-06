/** Czat z AI Kaczką (z kafelka na Home lub z kontekstem komponentu / urządzenia / skanu). */
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { useDeskState } from '@/desk/state';
import { DuckChatView, type DuckChatContext } from '@/features/assistant/DuckChatView';
import {
  clearPendingScanContext,
  getPendingScanContext,
  subscribePendingScanContext,
} from '@/features/assistant/scanContextStore';
import type { ScanContext, ScanDetectedItem } from '@/features/assistant/types';
import { useWideLayout } from '@/navigation/useWideLayout';

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseScanItems(raw: unknown): ScanDetectedItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ScanDetectedItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : null;
    if (!name) continue;
    items.push({
      name,
      detail: typeof obj.detail === 'string' && obj.detail.trim() ? obj.detail.trim() : null,
      category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : null,
      quantity: typeof obj.quantity === 'number' && Number.isInteger(obj.quantity) && obj.quantity >= 1 ? obj.quantity : 1,
      verification: typeof obj.verification === 'string' && obj.verification.trim() ? obj.verification.trim() : null,
      component_id:
        typeof obj.component_id === 'number' && Number.isInteger(obj.component_id) && obj.component_id > 0
          ? obj.component_id
          : null,
      function_description:
        typeof obj.function_description === 'string' && obj.function_description.trim()
          ? obj.function_description.trim()
          : null,
      reusability_note:
        typeof obj.reusability_note === 'string' && obj.reusability_note.trim() ? obj.reusability_note.trim() : null,
      origin: typeof obj.origin === 'string' && obj.origin.trim() ? obj.origin.trim() : null,
    });
  }
  return items;
}

function parseScanContext(raw: string | undefined): ScanContext | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const scan_type = obj.scan_type === 'pcb' || obj.scan_type === 'device' ? obj.scan_type : null;
    const device_id =
      typeof obj.device_id === 'number' && Number.isInteger(obj.device_id) && obj.device_id > 0 ? obj.device_id : null;
    const device_name = typeof obj.device_name === 'string' && obj.device_name.trim() ? obj.device_name.trim() : null;
    const part_numbers = Array.isArray(obj.part_numbers)
      ? obj.part_numbers.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).map((p) => p.trim())
      : [];
    const summary = typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : null;
    const detected_items = parseScanItems(obj.detected_items);
    const expected_items = parseScanItems(obj.expected_items);
    if (
      !scan_type &&
      !device_id &&
      !device_name &&
      part_numbers.length === 0 &&
      !summary &&
      detected_items.length === 0 &&
      expected_items.length === 0
    ) {
      return null;
    }
    return { scan_type, device_id, device_name, part_numbers, summary, detected_items, expected_items };
  } catch {
    return null;
  }
}

function useResolvedDuckContext(): DuckChatContext | null {
  const params = useLocalSearchParams<{
    component_id?: string;
    device_id?: string;
    label?: string;
    scan_context?: string;
    from_scan?: string;
  }>();

  const pendingFromScan = useSyncExternalStore(
    subscribePendingScanContext,
    getPendingScanContext,
    () => null,
  );

  useEffect(() => () => clearPendingScanContext(), []);

  return useMemo<DuckChatContext | null>(() => {
    if (params.from_scan === '1' && pendingFromScan) {
      return pendingFromScan;
    }
    const scanContext = parseScanContext(params.scan_context);
    const componentId = parsePositiveInt(params.component_id);
    const deviceId = parsePositiveInt(params.device_id) ?? scanContext?.device_id ?? null;
    const label = params.label?.trim() || scanContext?.device_name || null;
    if (componentId === null && deviceId === null && scanContext === null && label === null) return null;
    return { componentId, deviceId, label, scanContext };
  }, [params.component_id, params.device_id, params.from_scan, params.label, params.scan_context, pendingFromScan]);
}

function WideDuckChatRedirect() {
  const { openDuck } = useDeskState();
  const initialContext = useResolvedDuckContext();

  useEffect(() => {
    openDuck(initialContext);
  }, [initialContext, openDuck]);

  return <Redirect href="/" />;
}

function PhoneDuckChatScreen() {
  const initialContext = useResolvedDuckContext();
  return <DuckChatView initialContext={initialContext} />;
}

export default function DuckChatScreen() {
  return useWideLayout() ? <WideDuckChatRedirect /> : <PhoneDuckChatScreen />;
}
