import * as ImagePicker from 'expo-image-picker';

import { captureFromCameraView, pickManyFromGallery, recoverPendingCapture, takePhoto } from '../capture';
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

describe('captureFromCameraView (wizjer w aplikacji)', () => {
  const camera = (picture: Promise<{ uri: string } | undefined>) => {
    const order: string[] = [];
    return {
      order,
      takePictureAsync: jest.fn(() => {
        order.push('take');
        return picture.then((p) => {
          order.push('taken');
          return p;
        });
      }),
      pausePreview: jest.fn(async () => {
        order.push('pause');
      }),
    };
  };

  it('zdjęcie → pauza podglądu → obróbka i trwały zapis, bez systemowego aparatu', async () => {
    const cam = camera(Promise.resolve({ uri: 'file:///cache/Camera/shot.jpg' }));
    const result = await captureFromCameraView(cam);

    expect(result).toEqual({
      kind: 'ok',
      photo: { uri: 'file:///doc/shot.jpg.processed', width: 1600, height: 1200, sizeBytes: 300_000 },
    });
    expect(cam.takePictureAsync).toHaveBeenCalledWith({ quality: 1, exif: false });
    expect(processMock).toHaveBeenCalledWith('file:///cache/Camera/shot.jpg');
    expect(deleteIfInCache).toHaveBeenCalledWith('file:///cache/Camera/shot.jpg');
    expect(persistMock).toHaveBeenCalledWith('file:///cache/Camera/shot.jpg.processed', 'identification_scans');
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('pauza dopiero po zdjęciu (Android zrywa zdjęcie przy zapauzowanym podglądzie)', async () => {
    const cam = camera(Promise.resolve({ uri: 'file:///cache/a.jpg' }));
    await captureFromCameraView(cam);
    expect(cam.order).toEqual(['take', 'taken', 'pause']);
  });

  it('działa bez pausePreview i z innym bucketem', async () => {
    const result = await captureFromCameraView(
      { takePictureAsync: async () => ({ uri: 'file:///cache/b.jpg' }) },
      'pending_uploads',
    );
    expect(result.kind).toBe('ok');
    expect(persistMock).toHaveBeenCalledWith('file:///cache/b.jpg.processed', 'pending_uploads');
  });

  it('błąd pausePreview nie psuje wyniku', async () => {
    const cam = camera(Promise.resolve({ uri: 'file:///cache/c.jpg' }));
    cam.pausePreview.mockRejectedValueOnce(new Error('unbound'));
    expect((await captureFromCameraView(cam)).kind).toBe('ok');
  });

  it('nieudane zdjęcie → picker_failed, bez obróbki i pauzy', async () => {
    const cam = camera(Promise.reject(new Error('ImageCaptureFailed')));
    const result = await captureFromCameraView(cam);
    expect(result).toEqual({ kind: 'error', code: 'picker_failed', message: 'ImageCaptureFailed' });
    expect(processMock).not.toHaveBeenCalled();
    expect(cam.pausePreview).not.toHaveBeenCalled();
  });

  it('brak uri → picker_failed', async () => {
    const result = await captureFromCameraView({ takePictureAsync: async () => undefined });
    expect(result.kind === 'error' && result.code).toBe('picker_failed');
  });

  it('błąd obróbki mapowany na processing_failed', async () => {
    processMock.mockRejectedValueOnce(new ProcessingError('OOM'));
    const cam = camera(Promise.resolve({ uri: 'file:///cache/d.jpg' }));
    expect((await captureFromCameraView(cam)) as { code?: string }).toMatchObject({ kind: 'error', code: 'processing_failed' });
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

describe('photoStore na webie', () => {
  it('omija operacje na systemie plików i zwraca tymczasowe URI z sizeBytes 0', () => {
    const { Platform } = jest.requireActual<typeof import('react-native')>('react-native');
    const originalOs = Platform.OS;
    Platform.OS = 'web';
    try {
      const actualStore = jest.requireActual<typeof import('../photoStore')>('../photoStore');
      expect(actualStore.hasEnoughFreeSpace()).toBe(true);
      expect(actualStore.persistPhoto('blob:http://localhost/photo.jpg', 'identification_scans')).toEqual({
        uri: 'blob:http://localhost/photo.jpg',
        sizeBytes: 0,
      });
      expect(actualStore.photoExists('blob:http://localhost/photo.jpg')).toBe(true);
      expect(actualStore.photoExists('')).toBe(false);
      expect(() => actualStore.deletePhoto('blob:http://localhost/photo.jpg')).not.toThrow();
      expect(() => actualStore.deleteIfInCache('blob:http://localhost/photo.jpg')).not.toThrow();
      expect(actualStore.cleanupOrphans('identification_scans', [])).toBe(0);
    } finally {
      Platform.OS = originalOs;
    }
  });
});
