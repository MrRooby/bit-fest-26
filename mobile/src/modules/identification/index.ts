/**
 * Moduł identyfikacji AI: logika i dane bez GUI.
 *
 * Start aplikacji (po `configureCamera`):
 *   const repo = await getScanRepository();
 *   await startIdentificationStorage(repo);              // przerwane skany, osierocone pliki
 *   const recovered = await recoverPendingCapture();     // z modułu aparatu
 *   if (recovered) await resumeRecoveredCapture(repo, recovered);
 *
 * Ekrany:
 *   useIdentificationStatus()  czy „Nowy skan” jest dostępny
 *   useIdentificationScan()    start / retry / cancel jednego skanu
 *   useScanHistory()           historia offline
 *   containRect + bboxToViewRect + hitTest   ramki na zdjęciu (ScanImageOverlay)
 */
export {
  captureAndScan,
  deleteScan,
  isRetryable,
  resumeRecoveredCapture,
  scanPhoto,
  sendScan,
  startIdentificationStorage,
} from './scanService';
export type { IdentifyCaptureContext, ScanOutcome } from './scanService';
export { createScanRepository, getIdentificationDb } from './storage/identificationDb';
export type { LocalDetection, LocalScan, LocalScanSummary, ScanRepository, ScanStatus } from './storage/identificationDb';
export { bboxToViewRect, containRect, hitTest } from './overlayGeometry';
export type { Rect, Size } from './overlayGeometry';
export { getScanRepository, useIdentificationScan } from './hooks/useIdentificationScan';
export type { ScanPhase } from './hooks/useIdentificationScan';
export { useIdentificationStatus } from './hooks/useIdentificationStatus';
export { useScanHistory } from './hooks/useScanHistory';
