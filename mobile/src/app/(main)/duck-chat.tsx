/** Czat z AI Kaczką (z kafelka na Home lub z kontekstem komponentu / urządzenia / skanu). */
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { DuckChatView, type DuckChatContext } from '@/features/assistant/DuckChatView';
import type { ScanContext } from '@/features/assistant/types';
import { useWideLayout } from '@/navigation/useWideLayout';

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseScanContext(raw: string | undefined): ScanContext | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const device_id =
      typeof obj.device_id === 'number' && Number.isInteger(obj.device_id) && obj.device_id > 0 ? obj.device_id : null;
    const device_name = typeof obj.device_name === 'string' && obj.device_name.trim() ? obj.device_name.trim() : null;
    const part_numbers = Array.isArray(obj.part_numbers)
      ? obj.part_numbers.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).map((p) => p.trim())
      : [];
    const summary = typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : null;
    if (!device_id && !device_name && part_numbers.length === 0 && !summary) return null;
    return { device_id, device_name, part_numbers, summary };
  } catch {
    return null;
  }
}

function PhoneDuckChatScreen() {
  const params = useLocalSearchParams<{
    component_id?: string;
    device_id?: string;
    label?: string;
    scan_context?: string;
  }>();

  const initialContext = useMemo<DuckChatContext | null>(() => {
    const scanContext = parseScanContext(params.scan_context);
    const componentId = parsePositiveInt(params.component_id);
    const deviceId = parsePositiveInt(params.device_id) ?? scanContext?.device_id ?? null;
    const label = params.label?.trim() || scanContext?.device_name || null;
    if (componentId === null && deviceId === null && scanContext === null && label === null) return null;
    return { componentId, deviceId, label, scanContext };
  }, [params.component_id, params.device_id, params.label, params.scan_context]);

  return <DuckChatView initialContext={initialContext} />;
}

export default function DuckChatScreen() {
  return useWideLayout() ? <Redirect href="/" /> : <PhoneDuckChatScreen />;
}
