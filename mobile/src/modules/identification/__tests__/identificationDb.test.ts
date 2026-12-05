import type { IdentificationResponse, LocalPhoto } from '../../camera';
import { createScanRepository, migrate } from '../storage/identificationDb';
import { createTestDb } from '../testing/testDb';

let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++mockUuid}` }));

const photo: LocalPhoto = { uri: 'file:///doc/identification_scans/a.jpg', width: 1600, height: 1200, sizeBytes: 345_000 };

// Przykład A z docs/vlm/api_contract.md (skrócony).
const responseA: IdentificationResponse = {
  summary: 'Płytka Arduino Uno R3 z mikrokontrolerem ATmega328P.',
  scan_type: 'pcb',
  prompt_version: 'v5',
  model: 'qwen3-vl:4b-instruct',
  device: {
    manufacturer: 'Arduino',
    model: 'Uno R3',
    matched_device_id: null,
    manufacturer_doc_url: null,
    trust_points: null,
    trust_rank: null,
    known_components: [],
  },
  detections: [
    {
      category: 'mikrokontroler',
      name: 'Mikrokontroler ATmega328P',
      manufacturer: 'Microchip Technology',
      part_number: 'ATMEGA328P-PU',
      package_type: 'DIP-28',
      ocr_marking: 'ATMEGA328P-PU',
      function_description: 'Główny mikrokontroler wykonujący program użytkownika.',
      reusability_note: 'Warto odzyskać.',
      confidence: 0.95,
      bbox: { x: 0.34, y: 0.48, w: 0.18, h: 0.11 },
      matched_component_id: 42,
      trust_points: 120,
      trust_rank: 'verified',
      doc_url: 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega328P.pdf',
      doc_source: 'manufacturer',
      smd_lookup_url: null,
    },
    {
      category: 'tranzystor',
      name: 'Tranzystor SMD',
      manufacturer: null,
      part_number: null,
      package_type: 'SOT-23',
      ocr_marking: 'J3Y',
      function_description: 'Tranzystor przełączający NPN małej mocy.',
      reusability_note: null,
      confidence: 0.62,
      bbox: null,
      matched_component_id: null,
      trust_points: null,
      trust_rank: null,
      doc_url: null,
      doc_source: null,
      smd_lookup_url: 'https://www.smdcode.net/en/smd-code/J3Y',
    },
  ],
};

async function setup() {
  const db = createTestDb();
  await migrate(db);
  return { db, repo: createScanRepository(db) };
}

describe('migrate', () => {
  it('tworzy schemat raz i ustawia user_version', async () => {
    const db = createTestDb();
    await migrate(db);
    await migrate(db);
    expect(db.raw.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  });
});

describe('repozytorium skanów', () => {
  it('cykl: pending_upload → processing → completed, z wykryciami w kolejności', async () => {
    const { repo } = await setup();
    const created = await repo.createScan(photo, 'pcb', 1000);
    expect(created).toMatchObject({ status: 'pending_upload', photo, detectionCount: 0, createdAt: 1000 });

    await repo.markProcessing(created.localId);
    expect((await repo.getSummary(created.localId))?.status).toBe('processing');

    await repo.markCompleted(created.localId, responseA, 2000);
    const scan = await repo.getScan(created.localId);
    expect(scan).toMatchObject({
      status: 'completed',
      summary: responseA.summary,
      detectedDeviceName: 'Arduino Uno R3',
      model: 'qwen3-vl:4b-instruct',
      promptVersion: 'v5',
      completedAt: 2000,
      detectionCount: 2,
      device: responseA.device,
    });
    expect(scan!.detections.map((d) => d.position)).toEqual([1, 2]);
    // Wykrycia wracają w kształcie z API (bez pól lokalnych to dokładnie te same obiekty).
    expect(scan!.detections.map(({ localId: _l, position: _p, ...rest }) => rest)).toEqual(responseA.detections);
  });

  it('ponowne markCompleted podmienia wykrycia, nie dubluje', async () => {
    const { repo } = await setup();
    const { localId } = await repo.createScan(photo, 'pcb');
    await repo.markCompleted(localId, responseA);
    await repo.markCompleted(localId, { ...responseA, detections: [responseA.detections[1]] });
    expect((await repo.getScan(localId))!.detections).toHaveLength(1);
  });

  it('markFailed zapisuje błąd, markProcessing go czyści', async () => {
    const { repo } = await setup();
    const { localId } = await repo.createScan(photo, 'device');
    await repo.markFailed(localId, 'network', null);
    expect(await repo.getSummary(localId)).toMatchObject({ status: 'failed', errorKind: 'network', errorMessage: null });
    await repo.markProcessing(localId);
    expect(await repo.getSummary(localId)).toMatchObject({ status: 'processing', errorKind: null });
  });

  it('lista od najnowszych, z paginacją', async () => {
    const { repo } = await setup();
    await repo.createScan(photo, 'pcb', 1);
    await repo.createScan(photo, 'pcb', 3);
    await repo.createScan(photo, 'pcb', 2);
    expect((await repo.listScans()).map((s) => s.createdAt)).toEqual([3, 2, 1]);
    expect((await repo.listScans(1, 1)).map((s) => s.createdAt)).toEqual([2]);
  });

  it('deleteScan usuwa wykrycia kaskadowo i zwraca URI zdjęcia', async () => {
    const { db, repo } = await setup();
    const { localId } = await repo.createScan(photo, 'pcb');
    await repo.markCompleted(localId, responseA);
    expect(await repo.deleteScan(localId)).toBe(photo.uri);
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM local_identification_detections').get()).toEqual({ n: 0 });
    expect(await repo.deleteScan(localId)).toBeNull();
  });

  it('resetInterrupted przywraca przerwane skany', async () => {
    const { repo } = await setup();
    const { localId } = await repo.createScan(photo, 'pcb');
    await repo.markProcessing(localId);
    expect(await repo.resetInterrupted()).toBe(1);
    expect((await repo.getSummary(localId))?.status).toBe('pending_upload');
  });

  it('CHECK w schemacie odrzuca nieznany scan_type', async () => {
    const { repo } = await setup();
    await expect(repo.createScan(photo, 'laptop' as never)).rejects.toThrow();
  });

  it('subscribe dostaje powiadomienia o zmianach', async () => {
    const { repo } = await setup();
    const listener = jest.fn();
    const unsubscribe = repo.subscribe(listener);
    const { localId } = await repo.createScan(photo, 'pcb');
    await repo.markFailed(localId, 'timeout', null);
    unsubscribe();
    await repo.deleteScan(localId);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('listImageUris', async () => {
    const { repo } = await setup();
    await repo.createScan(photo, 'pcb');
    await repo.createScan({ ...photo, uri: 'file:///doc/identification_scans/b.jpg' }, 'pcb');
    expect((await repo.listImageUris()).sort()).toEqual([photo.uri, 'file:///doc/identification_scans/b.jpg']);
  });
});
