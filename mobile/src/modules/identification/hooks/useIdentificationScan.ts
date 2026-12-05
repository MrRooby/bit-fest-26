/**
 * Przebieg jednego skanu dla GUI: stany, anulowanie, ponowienie.
 *
 *   const scan = useIdentificationScan();
 *   scan.start('camera', 'pcb');        // aparat → historia → /identify
 *   scan.retry(localId);                // ponowienie skanu z historii
 *   scan.cancel();                      // przerwanie wysyłki (skan zostaje w historii jako failed/cancelled)
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ApiError, CaptureResult, ScanType } from '../../camera';
import { captureAndScan, sendScan, type ScanOutcome } from '../scanService';
import { createScanRepository, getIdentificationDb, type LocalScan, type ScanRepository } from '../storage/identificationDb';

export type ScanPhase =
  | { phase: 'idle' }
  | { phase: 'capturing' }
  | { phase: 'uploading'; localId?: string }
  | { phase: 'done'; scan: LocalScan }
  | { phase: 'failed'; scan: LocalScan; error: ApiError }
  | { phase: 'capture_failed'; result: Exclude<CaptureResult, { kind: 'ok' }> };

let repoPromise: Promise<ScanRepository> | null = null;

/** Wspólne repozytorium historii skanów dla całej aplikacji. */
export function getScanRepository(): Promise<ScanRepository> {
  if (!repoPromise) {
    repoPromise = getIdentificationDb().then(createScanRepository);
    repoPromise.catch(() => {
      repoPromise = null;
    });
  }
  return repoPromise;
}

function toPhase(outcome: ScanOutcome): ScanPhase {
  if (outcome.kind === 'capture') return { phase: 'capture_failed', result: outcome.result };
  if (outcome.error) return { phase: 'failed', scan: outcome.scan, error: outcome.error };
  return { phase: 'done', scan: outcome.scan };
}

export function useIdentificationScan() {
  const [state, setState] = useState<ScanPhase>({ phase: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const run = useCallback(async (task: (repo: ScanRepository, signal: AbortSignal) => Promise<ScanOutcome>) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const repo = await getScanRepository();
    const outcome = await task(repo, controller.signal);
    const next = toPhase(outcome);
    if (mountedRef.current) setState(next);
    return next;
  }, []);

  const start = useCallback(
    (source: 'camera' | 'gallery', scanType: ScanType) => {
      setState({ phase: 'capturing' });
      return run(async (repo, signal) => {
        // Faza „uploading” ustawiana przez subskrypcję: skan pojawia się w bazie tuż przed wysłaniem.
        const unsubscribe = repo.subscribe(() => {
          if (mountedRef.current) setState((s) => (s.phase === 'capturing' ? { phase: 'uploading' } : s));
        });
        try {
          return await captureAndScan(repo, source, scanType, signal);
        } finally {
          unsubscribe();
        }
      });
    },
    [run],
  );

  const retry = useCallback(
    (localId: string) => {
      setState({ phase: 'uploading', localId });
      return run((repo, signal) => sendScan(repo, localId, signal));
    },
    [run],
  );

  const cancel = useCallback(() => controllerRef.current?.abort(), []);
  const reset = useCallback(() => setState({ phase: 'idle' }), []);

  return { state, start, retry, cancel, reset };
}
