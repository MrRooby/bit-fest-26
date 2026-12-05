import { File } from 'expo-file-system';

import { cleanupOrphans, deletePhoto, identify, pickFromGallery, takePhoto, type LocalPhoto } from '../../camera';
import {
  captureAndScan,
  deleteScan,
  isRetryable,
  resumeRecoveredCapture,
  scanPhoto,
  sendScan,
  startIdentificationStorage,
} from '../scanService';
import { createScanRepository, migrate } from '../storage/identificationDb';
import { createTestDb } from '../testing/testDb';

let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++mockUuid}` }));
jest.mock('expo-file-system', () => ({ File: jest.fn() }));
jest.mock('../../camera', () => ({
  identify: jest.fn(),
  takePhoto: jest.fn(),
  pickFromGallery: jest.fn(),
  deletePhoto: jest.fn(),
  cleanupOrphans: jest.fn(),
}));

const identifyMock = identify as jest.Mock;
const photo: LocalPhoto = { uri: 'file:///doc/identification_scans/a.jpg', width: 1600, height: 1200, sizeBytes: 1000 };
const response = {
  summary: 'Router',
  scan_type: 'device',
  prompt_version: 'v5',
  model: 'm',
  device: {
    manufacturer: 'TP-Link',
    model: 'TL-WR740N',
    matched_device_id: 9,
    manufacturer_doc_url: null,
    trust_points: 110,
    trust_rank: 'verified',
    known_components: [],
  },
  detections: [],
};

async function setup() {
  const db = createTestDb();
  await migrate(db);
  return createScanRepository(db);
}

beforeEach(() => {
  jest.clearAllMocks();
  (File as unknown as jest.Mock).mockImplementation(() => ({ exists: true }));
});

it('scanPhoto: zapis w historii przed wysłaniem, potem wynik', async () => {
  const repo = await setup();
  identifyMock.mockImplementation(async () => {
    // W chwili wysyłki skan już jest w bazie jako processing.
    expect((await repo.listScans())[0].status).toBe('processing');
    return { ok: true, data: response };
  });
  const outcome = await scanPhoto(repo, photo, 'device');
  expect(outcome.kind === 'scan' && outcome.scan).toMatchObject({ status: 'completed', detectedDeviceName: 'TP-Link TL-WR740N' });
  expect(identifyMock).toHaveBeenCalledWith(photo, 'device', { signal: undefined });
});

it('błąd sieci zostawia skan w historii jako failed i da się go ponowić', async () => {
  const repo = await setup();
  identifyMock.mockResolvedValueOnce({ ok: false, error: { kind: 'network' } });
  const first = await scanPhoto(repo, photo, 'pcb');
  expect(first.kind === 'scan' && first.scan.status).toBe('failed');
  expect(first.kind === 'scan' && isRetryable(first.scan.errorKind)).toBe(true);

  identifyMock.mockResolvedValueOnce({ ok: true, data: { ...response, scan_type: 'pcb' } });
  const retried = await sendScan(repo, first.kind === 'scan' ? first.scan.localId : '');
  expect(retried.kind === 'scan' && retried.scan.status).toBe('completed');
});

it('brak pliku zdjęcia → failed bez wysyłania', async () => {
  const repo = await setup();
  (File as unknown as jest.Mock).mockImplementation(() => ({ exists: false }));
  const outcome = await scanPhoto(repo, photo, 'pcb');
  expect(identifyMock).not.toHaveBeenCalled();
  expect(outcome.kind === 'scan' && outcome.scan.status).toBe('failed');
});

it('captureAndScan: anulowanie aparatu nie tworzy wpisu', async () => {
  const repo = await setup();
  (takePhoto as jest.Mock).mockResolvedValue({ kind: 'cancelled' });
  expect(await captureAndScan(repo, 'camera', 'pcb')).toEqual({ kind: 'capture', result: { kind: 'cancelled' } });
  expect(await repo.listScans()).toEqual([]);
});

it('captureAndScan: galeria z kontekstem identify', async () => {
  const repo = await setup();
  (pickFromGallery as jest.Mock).mockResolvedValue({ kind: 'ok', photo });
  identifyMock.mockResolvedValue({ ok: true, data: response });
  await captureAndScan(repo, 'gallery', 'device');
  expect(pickFromGallery).toHaveBeenCalledWith({
    bucket: 'identification_scans',
    context: { purpose: 'identify', scanType: 'device' },
  });
});

it('resumeRecoveredCapture: tylko kontekst identify', async () => {
  const repo = await setup();
  identifyMock.mockResolvedValue({ ok: true, data: response });
  const ok = { kind: 'ok' as const, photo };
  expect(
    await resumeRecoveredCapture(repo, { context: { purpose: 'draft' }, bucket: 'pending_uploads', result: ok }),
  ).toBeNull();
  const resumed = await resumeRecoveredCapture(repo, {
    context: { purpose: 'identify', scanType: 'device' },
    bucket: 'identification_scans',
    result: ok,
  });
  expect(resumed?.kind).toBe('scan');
});

it('deleteScan usuwa też plik', async () => {
  const repo = await setup();
  const { localId } = await repo.createScan(photo, 'pcb');
  await deleteScan(repo, localId);
  expect(deletePhoto).toHaveBeenCalledWith(photo.uri);
  expect(await repo.listScans()).toEqual([]);
});

it('startIdentificationStorage: reset przerwanych i sprzątanie plików', async () => {
  const repo = await setup();
  const { localId } = await repo.createScan(photo, 'pcb');
  await repo.markProcessing(localId);
  await startIdentificationStorage(repo);
  expect((await repo.getSummary(localId))?.status).toBe('pending_upload');
  expect(cleanupOrphans).toHaveBeenCalledWith('identification_scans', [photo.uri]);
});

it('isRetryable', () => {
  expect(isRetryable('ai_busy')).toBe(true);
  expect(isRetryable('too_large')).toBe(false);
  expect(isRetryable('unsupported')).toBe(false);
  expect(isRetryable(null)).toBe(false);
});
