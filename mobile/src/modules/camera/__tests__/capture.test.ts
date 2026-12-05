import * as ImagePicker from 'expo-image-picker';

import { pickManyFromGallery, recoverPendingCapture, takePhoto } from '../capture';
import { deleteIfInCache, persistPhoto, StorageError } from '../photoStore';
import { processImage, ProcessingError } from '../processImage';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- oficjalny mock biblioteki
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(),
}));
jest.mock('../processImage', () => {
  class ProcessingError extends Error {}
  return { ProcessingError, processImage: jest.fn() };
});
jest.mock('../photoStore', () => {
  class StorageError extends Error {}
  return { StorageError, persistPhoto: jest.fn(), deleteIfInCache: jest.fn() };
});

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const processMock = processImage as jest.Mock;
const persistMock = persistPhoto as jest.Mock;

const asset = (uri: string) => ({ uri, width: 4000, height: 3000 });

beforeEach(() => {
  jest.clearAllMocks();
  picker.getCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true } as never);
  processMock.mockImplementation(async (uri: string) => ({ uri: `${uri}.processed`, width: 1600, height: 1200 }));
  persistMock.mockImplementation((uri: string) => ({ uri: `file:///doc/${uri.split('/').pop()}`, sizeBytes: 300_000 }));
});

describe('takePhoto', () => {
  it('przetwarza, sprząta cache i zapisuje trwale', async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [asset('file:///cache/raw.jpg')] } as never);
    const result = await takePhoto({ context: { purpose: 'identify' } });

    expect(result).toEqual({
      kind: 'ok',
      photo: { uri: 'file:///doc/raw.jpg.processed', width: 1600, height: 1200, sizeBytes: 300_000 },
    });
    expect(processMock).toHaveBeenCalledWith('file:///cache/raw.jpg');
    expect(deleteIfInCache).toHaveBeenCalledWith('file:///cache/raw.jpg');
    expect(persistMock).toHaveBeenCalledWith('file:///cache/raw.jpg.processed', 'identification_scans');
  });

  it('bez uprawnienia nie otwiera aparatu', async () => {
    picker.getCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    const result = await takePhoto();
    expect(result).toEqual({ kind: 'permission_denied', canAskAgain: false });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('anulowanie', async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await takePhoto()).toEqual({ kind: 'cancelled' });
  });

  it('brak aplikacji aparatu', async () => {
    picker.launchCameraAsync.mockRejectedValue(Object.assign(new Error('x'), { code: 'ERR_MISSING_ACTIVITY_TO_HANDLE_INTENT' }));
    const result = await takePhoto();
    expect(result.kind === 'error' && result.code).toBe('no_camera_app');
  });

  it('odmowa WRITE_EXTERNAL_STORAGE na starym Androidzie → permission_denied', async () => {
    picker.launchCameraAsync.mockRejectedValue(Object.assign(new Error('x'), { code: 'ERR_USER_REJECTED_PERMISSIONS' }));
    const result = await takePhoto();
    expect(result.kind).toBe('permission_denied');
  });

  it('błąd obróbki i zapisu mapowany na kody', async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [asset('file:///cache/a.jpg')] } as never);
    processMock.mockRejectedValueOnce(new ProcessingError('OOM'));
    expect((await takePhoto()) as { code?: string }).toMatchObject({ kind: 'error', code: 'processing_failed' });

    persistMock.mockImplementationOnce(() => {
      throw new StorageError('brak miejsca');
    });
    expect((await takePhoto()) as { code?: string }).toMatchObject({ kind: 'error', code: 'storage_failed' });
  });
});

describe('pickManyFromGallery', () => {
  it('domyślnie zapisuje do pending_uploads, po kolei', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [asset('file:///cache/1.jpg'), asset('file:///cache/2.jpg')],
    } as never);
    const results = await pickManyFromGallery(5);
    expect(results.map((r) => r.kind)).toEqual(['ok', 'ok']);
    expect(persistMock).toHaveBeenCalledWith(expect.any(String), 'pending_uploads');
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: 'images', allowsMultipleSelection: true, selectionLimit: 5 }),
    );
  });
});

describe('recoverPendingCapture', () => {
  it('nic do odzyskania', async () => {
    picker.getPendingResultAsync.mockResolvedValue(null);
    expect(await recoverPendingCapture()).toBeNull();
  });

  it('odzyskuje zdjęcie z kontekstem zapisanym przed otwarciem aparatu', async () => {
    // Symulacja: aparat otwarty, proces ubity, promise nigdy się nie rozwiązuje.
    picker.launchCameraAsync.mockReturnValue(new Promise(() => undefined) as never);
    void takePhoto({ bucket: 'pending_uploads', context: { purpose: 'draft', draftId: 'd1' } });
    await new Promise<void>((r) => setImmediate(r));

    picker.getPendingResultAsync.mockResolvedValue({ canceled: false, assets: [asset('file:///cache/lost.jpg')] } as never);
    const recovered = await recoverPendingCapture();

    expect(recovered?.context).toEqual({ purpose: 'draft', draftId: 'd1' });
    expect(recovered?.bucket).toBe('pending_uploads');
    expect(recovered?.result.kind).toBe('ok');
  });
});
