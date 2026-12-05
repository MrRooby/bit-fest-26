/**
 * Lokalna historia skanów AI w SQLite (etap 3, `ai_docks/etap_3_frontend_rn.md`, sekcja 2).
 *
 * Różnice względem etapu 3, wynikające z faktycznego backendu (`/api/identification/identify`
 * jest synchroniczny i nie ma endpointów review/confirm):
 * - brak `remote_scan_id`, `remote_detection_id`, `review_status`, `confirmed_component_id`;
 * - statusy: `pending_upload` → `processing` → `completed` | `failed` (bez `queued`);
 * - kolumny wykryć mają nazwy pól z API (`category`, `part_number`, `doc_url`, ...).
 *
 * Osobny plik bazy (`identification.db`), żeby nie wiązać się ze schematem przyszłych paczek offline.
 * Zdjęcia nie są w bazie: `local_image_uri` wskazuje plik z modułu aparatu.
 */
import { randomUUID } from 'expo-crypto';

import type { ApiErrorKind, BBox, IdentificationResponse, IdentifiedDetection, IdentifiedDevice, LocalPhoto, ScanType } from '../../camera';

// ---------- Minimalny interfejs bazy (spełnia go `SQLiteDatabase` z expo-sqlite) ----------

export type SqlValue = string | number | null;

export interface SqlDb {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SqlValue[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

// ---------- Schemat ----------

const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE local_identification_scans (
    local_id             TEXT PRIMARY KEY,
    scan_type            TEXT NOT NULL CHECK (scan_type IN ('pcb', 'device')),
    local_image_uri      TEXT NOT NULL,
    image_width          INTEGER NOT NULL,
    image_height         INTEGER NOT NULL,
    image_size_bytes     INTEGER NOT NULL,
    status               TEXT NOT NULL CHECK (status IN ('pending_upload', 'processing', 'completed', 'failed')),
    summary              TEXT,
    detected_device_name TEXT,
    device_json          TEXT,
    model                TEXT,
    prompt_version       TEXT,
    error_kind           TEXT,
    error_message        TEXT,
    created_at           INTEGER NOT NULL,
    completed_at         INTEGER
  );
  CREATE INDEX idx_local_scans_created ON local_identification_scans (created_at DESC);

  CREATE TABLE local_identification_detections (
    local_id             TEXT PRIMARY KEY,
    local_scan_id        TEXT NOT NULL REFERENCES local_identification_scans (local_id) ON DELETE CASCADE,
    position             INTEGER NOT NULL,
    category             TEXT NOT NULL,
    name                 TEXT NOT NULL,
    manufacturer         TEXT,
    part_number          TEXT,
    package_type         TEXT,
    ocr_marking          TEXT,
    function_description TEXT NOT NULL,
    reusability_note     TEXT,
    confidence           REAL NOT NULL,
    bbox_json            TEXT,
    matched_component_id INTEGER,
    trust_points         INTEGER,
    trust_rank           TEXT,
    doc_url              TEXT,
    doc_source           TEXT,
    smd_lookup_url       TEXT
  );
  CREATE INDEX idx_local_detections_scan ON local_identification_detections (local_scan_id, position);
  `,
];

/** Wersjonowanie przez `PRAGMA user_version`: każda migracja wykonuje się raz, w transakcji. */
export async function migrate(db: SqlDb): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

let dbPromise: Promise<SqlDb> | null = null;

/** Jedno połączenie na całą aplikację. */
export function getIdentificationDb(): Promise<SqlDb> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // Import leniwy: testy podstawiają własną bazę i nie ładują natywnego modułu.
      const SQLite = await import('expo-sqlite');
      const db = await SQLite.openDatabaseAsync('identification.db');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await migrate(db);
      return db;
    })();
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

// ---------- Typy rekordów ----------

export type ScanStatus = 'pending_upload' | 'processing' | 'completed' | 'failed';

export type LocalScanSummary = {
  localId: string;
  scanType: ScanType;
  photo: LocalPhoto;
  status: ScanStatus;
  summary: string | null;
  detectedDeviceName: string | null;
  detectionCount: number;
  errorKind: ApiErrorKind | null;
  errorMessage: string | null;
  createdAt: number;
  completedAt: number | null;
};

export type LocalDetection = IdentifiedDetection & { localId: string; position: number };

export type LocalScan = LocalScanSummary & {
  device: IdentifiedDevice | null;
  model: string | null;
  promptVersion: string | null;
  detections: LocalDetection[];
};

type ScanRow = {
  local_id: string;
  scan_type: ScanType;
  local_image_uri: string;
  image_width: number;
  image_height: number;
  image_size_bytes: number;
  status: ScanStatus;
  summary: string | null;
  detected_device_name: string | null;
  device_json: string | null;
  model: string | null;
  prompt_version: string | null;
  error_kind: ApiErrorKind | null;
  error_message: string | null;
  created_at: number;
  completed_at: number | null;
  detection_count?: number;
};

type DetectionRow = {
  local_id: string;
  position: number;
  category: string;
  name: string;
  manufacturer: string | null;
  part_number: string | null;
  package_type: string | null;
  ocr_marking: string | null;
  function_description: string;
  reusability_note: string | null;
  confidence: number;
  bbox_json: string | null;
  matched_component_id: number | null;
  trust_points: number | null;
  trust_rank: IdentifiedDetection['trust_rank'];
  doc_url: string | null;
  doc_source: IdentifiedDetection['doc_source'];
  smd_lookup_url: string | null;
};

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function toSummary(row: ScanRow): LocalScanSummary {
  return {
    localId: row.local_id,
    scanType: row.scan_type,
    photo: {
      uri: row.local_image_uri,
      width: row.image_width,
      height: row.image_height,
      sizeBytes: row.image_size_bytes,
    },
    status: row.status,
    summary: row.summary,
    detectedDeviceName: row.detected_device_name,
    detectionCount: row.detection_count ?? 0,
    errorKind: row.error_kind,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function toDetection(row: DetectionRow): LocalDetection {
  return {
    localId: row.local_id,
    position: row.position,
    category: row.category,
    name: row.name,
    manufacturer: row.manufacturer,
    part_number: row.part_number,
    package_type: row.package_type,
    ocr_marking: row.ocr_marking,
    function_description: row.function_description,
    reusability_note: row.reusability_note,
    confidence: row.confidence,
    bbox: parseJson<BBox>(row.bbox_json),
    matched_component_id: row.matched_component_id,
    trust_points: row.trust_points,
    trust_rank: row.trust_rank,
    doc_url: row.doc_url,
    doc_source: row.doc_source,
    smd_lookup_url: row.smd_lookup_url,
  };
}

function deviceName(device: IdentifiedDevice): string | null {
  const name = [device.manufacturer, device.model].filter(Boolean).join(' ').trim();
  return name || null;
}

// ---------- Repozytorium ----------

export type ScanRepository = ReturnType<typeof createScanRepository>;

export function createScanRepository(db: SqlDb) {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const SUMMARY_SELECT = `
    SELECT s.*, (SELECT COUNT(*) FROM local_identification_detections d WHERE d.local_scan_id = s.local_id) AS detection_count
    FROM local_identification_scans s`;

  async function getSummary(localId: string): Promise<LocalScanSummary | null> {
    const row = await db.getFirstAsync<ScanRow>(`${SUMMARY_SELECT} WHERE s.local_id = ?`, [localId]);
    return row ? toSummary(row) : null;
  }

  return {
    /** Powiadamia o każdej zmianie historii (lista w GUI może się odświeżyć). */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async createScan(photo: LocalPhoto, scanType: ScanType, now = Date.now()): Promise<LocalScanSummary> {
      const localId = randomUUID();
      await db.runAsync(
        `INSERT INTO local_identification_scans
           (local_id, scan_type, local_image_uri, image_width, image_height, image_size_bytes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending_upload', ?)`,
        [localId, scanType, photo.uri, photo.width, photo.height, photo.sizeBytes, now],
      );
      notify();
      return (await getSummary(localId))!;
    },

    async markProcessing(localId: string): Promise<void> {
      await db.runAsync(
        `UPDATE local_identification_scans SET status = 'processing', error_kind = NULL, error_message = NULL WHERE local_id = ?`,
        [localId],
      );
      notify();
    },

    async markCompleted(localId: string, response: IdentificationResponse, now = Date.now()): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM local_identification_detections WHERE local_scan_id = ?', [localId]);
        await db.runAsync(
          `UPDATE local_identification_scans
             SET status = 'completed', summary = ?, detected_device_name = ?, device_json = ?, model = ?,
                 prompt_version = ?, scan_type = ?, error_kind = NULL, error_message = NULL, completed_at = ?
           WHERE local_id = ?`,
          [
            response.summary,
            deviceName(response.device),
            JSON.stringify(response.device),
            response.model,
            response.prompt_version,
            response.scan_type,
            now,
            localId,
          ],
        );
        let position = 1;
        for (const d of response.detections) {
          await db.runAsync(
            `INSERT INTO local_identification_detections
               (local_id, local_scan_id, position, category, name, manufacturer, part_number, package_type, ocr_marking,
                function_description, reusability_note, confidence, bbox_json, matched_component_id, trust_points,
                trust_rank, doc_url, doc_source, smd_lookup_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              randomUUID(),
              localId,
              position,
              d.category,
              d.name,
              d.manufacturer,
              d.part_number,
              d.package_type,
              d.ocr_marking,
              d.function_description,
              d.reusability_note,
              d.confidence,
              d.bbox ? JSON.stringify(d.bbox) : null,
              d.matched_component_id,
              d.trust_points,
              d.trust_rank,
              d.doc_url,
              d.doc_source,
              d.smd_lookup_url,
            ],
          );
          position += 1;
        }
      });
      notify();
    },

    async markFailed(localId: string, kind: ApiErrorKind, message: string | null): Promise<void> {
      await db.runAsync(
        `UPDATE local_identification_scans SET status = 'failed', error_kind = ?, error_message = ? WHERE local_id = ?`,
        [kind, message, localId],
      );
      notify();
    },

    /** Historia od najnowszych. */
    async listScans(limit = 100, offset = 0): Promise<LocalScanSummary[]> {
      const rows = await db.getAllAsync<ScanRow>(`${SUMMARY_SELECT} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`, [
        limit,
        offset,
      ]);
      return rows.map(toSummary);
    },

    getSummary,

    async getScan(localId: string): Promise<LocalScan | null> {
      const row = await db.getFirstAsync<ScanRow>(`${SUMMARY_SELECT} WHERE s.local_id = ?`, [localId]);
      if (!row) return null;
      const detections = await db.getAllAsync<DetectionRow>(
        'SELECT * FROM local_identification_detections WHERE local_scan_id = ? ORDER BY position',
        [localId],
      );
      return {
        ...toSummary(row),
        device: parseJson<IdentifiedDevice>(row.device_json),
        model: row.model,
        promptVersion: row.prompt_version,
        detections: detections.map(toDetection),
      };
    },

    /** Usuwa skan (wykrycia kaskadowo). Zwraca URI zdjęcia do usunięcia przez wywołującego. */
    async deleteScan(localId: string): Promise<string | null> {
      const row = await db.getFirstAsync<{ local_image_uri: string }>(
        'SELECT local_image_uri FROM local_identification_scans WHERE local_id = ?',
        [localId],
      );
      if (!row) return null;
      await db.runAsync('DELETE FROM local_identification_scans WHERE local_id = ?', [localId]);
      notify();
      return row.local_image_uri;
    },

    /** Wszystkie zdjęcia używane przez historię (do `cleanupOrphans('identification_scans', ...)`). */
    async listImageUris(): Promise<string[]> {
      const rows = await db.getAllAsync<{ local_image_uri: string }>(
        'SELECT local_image_uri FROM local_identification_scans',
        [],
      );
      return rows.map((r) => r.local_image_uri);
    },

    /** Skany przerwane zamknięciem aplikacji w trakcie wysyłki wracają do `pending_upload`. */
    async resetInterrupted(): Promise<number> {
      const result = await db.runAsync(
        `UPDATE local_identification_scans SET status = 'pending_upload' WHERE status = 'processing'`,
        [],
      );
      if (result.changes > 0) notify();
      return result.changes;
    },
  };
}
