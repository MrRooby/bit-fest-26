import AsyncStorage from '@react-native-async-storage/async-storage';

import { deletePhoto, photoExists } from '../photoStore';
import type { LocalPhoto } from '../types';
import { uploadImage } from '../upload';
import {
  attachToItem,
  discardDraft,
  enqueueDraftPhoto,
  enqueueForItem,
  flush,
  getQueue,
  retryEntry,
  startUploadQueue,
} from '../uploadQueue';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- oficjalny mock biblioteki
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-community/netinfo', () => ({ addEventListener: jest.fn(() => jest.fn()) }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${++mockUuid}` }));
jest.mock('../photoStore', () => ({
  deletePhoto: jest.fn(),
  photoExists: jest.fn(() => true),
  cleanupOrphans: jest.fn(),
}));
jest.mock('../upload', () => ({ uploadImage: jest.fn() }));

const uploadMock = uploadImage as jest.Mock;
const photo = (n: number): LocalPhoto => ({ uri: `file:///doc/pending_uploads/${n}.jpg`, width: 1, height: 1, sizeBytes: 100 });

beforeEach(async () => {
  jest.clearAllMocks();
  (photoExists as jest.Mock).mockReturnValue(true);
  await AsyncStorage.clear();
});

it('szkic czeka na rekord, a po attachToItem zdjęcia są wysyłane i sprzątane', async () => {
  uploadMock.mockResolvedValue({ ok: true, data: { id: 1 } });
  await enqueueDraftPhoto('draft-1', photo(1));
  await enqueueDraftPhoto('draft-1', photo(2));

  await flush();
  expect(uploadMock).not.toHaveBeenCalled();
  expect((await getQueue()).map((e) => e.status)).toEqual(['waiting_for_item', 'waiting_for_item']);

  await attachToItem('draft-1', 'component', 77);
  await flush();

  expect(uploadMock).toHaveBeenCalledTimes(2);
  expect(uploadMock).toHaveBeenCalledWith(expect.objectContaining({ uri: photo(1).uri }), 'component', 77);
  expect(deletePhoto).toHaveBeenCalledWith(photo(1).uri);
  expect(await getQueue()).toEqual([]);
});

it('błąd przejściowy zostawia wpis w pending i zatrzymuje wysyłkę', async () => {
  uploadMock.mockResolvedValue({ ok: false, error: { kind: 'network' } });
  await enqueueForItem('listing', 3, photo(1));
  await enqueueForItem('listing', 3, photo(2));
  await flush();

  const queue = await getQueue();
  expect(queue[0]).toMatchObject({ status: 'pending', attempts: 1 });
  expect(queue[1]).toMatchObject({ status: 'pending', attempts: 0 });
});

it('błąd trwały (404) → failed, bez ponowień; retryEntry przywraca', async () => {
  uploadMock.mockResolvedValueOnce({ ok: false, error: { kind: 'not_found', status: 404 } });
  const entry = await enqueueForItem('device', 9, photo(1));
  await flush();
  expect((await getQueue())[0]).toMatchObject({ status: 'failed', lastError: { kind: 'not_found' } });

  uploadMock.mockResolvedValueOnce({ ok: true, data: {} });
  await retryEntry(entry.id);
  await flush();
  expect(await getQueue()).toEqual([]);
});

it('po 5 nieudanych próbach przejściowych → failed', async () => {
  uploadMock.mockResolvedValue({ ok: false, error: { kind: 'timeout' } });
  await enqueueForItem('device', 9, photo(1));
  for (let i = 0; i < 5; i += 1) await flush();
  expect((await getQueue())[0]).toMatchObject({ status: 'failed', attempts: 5 });
});

it('discardDraft usuwa wpisy i pliki szkicu', async () => {
  await enqueueDraftPhoto('draft-x', photo(1));
  await enqueueDraftPhoto('draft-y', photo(2));
  await discardDraft('draft-x');
  expect(deletePhoto).toHaveBeenCalledWith(photo(1).uri);
  expect((await getQueue()).map((e) => e.draftId)).toEqual(['draft-y']);
});

it('wpis bez pliku na dysku jest usuwany', async () => {
  (photoExists as jest.Mock).mockReturnValue(false);
  await enqueueForItem('component', 1, photo(1));
  await flush();
  expect(uploadMock).not.toHaveBeenCalled();
  expect(await getQueue()).toEqual([]);
});

it('startUploadQueue: uploading → pending, stare szkice usunięte', async () => {
  const old = Date.now() - 8 * 24 * 60 * 60 * 1000;
  await AsyncStorage.setItem(
    'camera.uploadQueue.v1',
    JSON.stringify([
      { id: 'a', localUri: 'u1', sizeBytes: 1, status: 'uploading', draftId: null, itemType: 'component', itemId: 1, attempts: 0, lastError: null, createdAt: Date.now() },
      { id: 'b', localUri: 'u2', sizeBytes: 1, status: 'waiting_for_item', draftId: 'd', itemType: null, itemId: null, attempts: 0, lastError: null, createdAt: old },
    ]),
  );
  uploadMock.mockResolvedValue({ ok: false, error: { kind: 'network' } });

  const stop = await startUploadQueue();
  await flush();
  stop();

  const queue = await getQueue();
  expect(queue.map((e) => [e.id, e.status])).toEqual([['a', 'pending']]);
  expect(deletePhoto).toHaveBeenCalledWith('u2');
});
