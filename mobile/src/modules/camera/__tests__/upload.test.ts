import { File } from 'expo-file-system';

import { configureCamera } from '../config';
import {
  __resetUploadStateForTests,
  getIdentificationStatus,
  identify,
  parseRetryAfter,
  uploadImage,
} from '../upload';
import type { LocalPhoto } from '../types';

jest.mock('expo-file-system', () => {
  class MockFile {
    readonly uri: string;
    readonly name = 'photo.jpg';
    readonly type = 'image/jpeg';

    constructor(uri: string) {
      this.uri = uri;
    }

    async bytes(): Promise<Uint8Array> {
      return new Uint8Array([0xff, 0xd8]);
    }
  }
  return { File: MockFile };
});

const photo: LocalPhoto = { uri: 'file:///doc/identification_scans/a.jpg', width: 1600, height: 1200, sizeBytes: 400_000 };

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  configureCamera({ getBaseUrl: () => 'http://192.168.1.10:8000/', getUsername: () => 'mrrooby' });
  __resetUploadStateForTests();
});

describe('identify', () => {
  it('wysyła multipart bez ręcznego Content-Type, z X-User, na poprawny URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { summary: 'ok', detections: [] }));
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const result = await identify(photo, 'device');

    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://192.168.1.10:8000/api/identification/identify');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBeUndefined();
    expect(init.headers['X-User']).toBe('mrrooby');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.signal).toBeDefined();
    const fileCall = appendSpy.mock.calls.find(([key]) => key === 'file');
    expect(fileCall?.[1]).toBeInstanceOf(File);
    expect((fileCall?.[1] as unknown as { uri: string; bytes: () => Promise<Uint8Array> }).uri).toBe(photo.uri);
    expect(typeof (fileCall?.[1] as unknown as { bytes: () => Promise<Uint8Array> }).bytes).toBe('function');
    appendSpy.mockRestore();
  });

  it.each<[number, { error: string; message: string } | null, Record<string, string>, string]>([
    [413, { error: 'image_too_large', message: 'Za duże' }, {}, 'too_large'],
    [415, { error: 'unsupported_image', message: 'Zły format' }, {}, 'unsupported'],
    [422, { error: 'validation_error', message: 'Błąd' }, {}, 'validation'],
    [429, { error: 'rate_limited', message: 'Limit' }, { 'Retry-After': '12' }, 'rate_limited'],
    [502, { error: 'ai_upstream_error', message: 'x' }, {}, 'ai_upstream'],
    [503, { error: 'ai_disabled', message: 'x' }, {}, 'ai_disabled'],
    [503, { error: 'ai_busy', message: 'x' }, { 'Retry-After': '30' }, 'ai_busy'],
    [504, { error: 'ai_timeout', message: 'x' }, {}, 'ai_timeout'],
    [500, null, {}, 'server'],
  ])('status %i → %s', async (status, body, headers, kind) => {
    fetchMock.mockResolvedValue(jsonResponse(status, body, headers));
    const result = await identify(photo, 'pcb');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe(kind);
      expect(result.error.status).toBe(status);
      if (body) expect(result.error.message).toBe(body.message);
      if (headers['Retry-After']) expect(result.error.retryAfterSec).toBe(Number(headers['Retry-After']));
    }
  });

  it('503 bez kodu AI (np. proxy) to zwykły błąd serwera', async () => {
    fetchMock.mockResolvedValue(jsonResponse(503, null));
    const result = await identify(photo, 'pcb');
    expect(!result.ok && result.error.kind).toBe('server');
  });

  it('błąd sieci → network', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const result = await identify(photo, 'pcb');
    expect(!result.ok && result.error.kind).toBe('network');
  });

  it('timeout → timeout', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    const pending = identify(photo, 'pcb');
    jest.advanceTimersByTime(75_000);
    const result = await pending;
    jest.useRealTimers();
    expect(!result.ok && result.error.kind).toBe('timeout');
  });

  it('anulowanie przez sygnał GUI → cancelled', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    const controller = new AbortController();
    const pending = identify(photo, 'pcb', { signal: controller.signal });
    controller.abort();
    const result = await pending;
    expect(!result.ok && result.error.kind).toBe('cancelled');
  });

  it('bez wybranego serwera nie wysyła nic', async () => {
    configureCamera({ getBaseUrl: () => null });
    const result = await identify(photo, 'pcb');
    expect(!result.ok && result.error.kind).toBe('no_server');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('limit z /status jest sprawdzany lokalnie przed wysłaniem', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { enabled: true, scan_types: ['pcb', 'device'], max_image_mb: 1, provider_type: 'local' }),
    );
    await getIdentificationStatus();
    const result = await identify({ ...photo, sizeBytes: 2 * 1024 * 1024 }, 'pcb');
    expect(!result.ok && result.error.kind).toBe('too_large');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('uploadImage', () => {
  it('format {detail} z HTTPException trafia do message', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: 'Nie ma komponentu o id 5.' }));
    const result = await uploadImage(photo, 'component', 5);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('not_found');
      expect(result.error.message).toBe('Nie ma komponentu o id 5.');
    }
  });

  it('domyślne 422 FastAPI (detail jako lista) nie psuje parsowania', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { detail: [{ loc: ['body', 'file'], msg: 'Field required' }] }));
    const result = await uploadImage(photo, 'listing', 1);
    expect(!result.ok && result.error).toEqual({ kind: 'validation', status: 422, message: undefined, retryAfterSec: undefined });
  });

  it('wymaga wybranego użytkownika (X-User)', async () => {
    configureCamera({ getUsername: () => null });
    const result = await uploadImage(photo, 'component', 1);
    expect(!result.ok && result.error.kind).toBe('unauthorized');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('wysyła item_type i item_id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 9 }));
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const result = await uploadImage(photo, 'device', 42);
    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe('http://192.168.1.10:8000/api/images');
    expect(appendSpy).toHaveBeenCalledWith('item_type', 'device');
    expect(appendSpy).toHaveBeenCalledWith('item_id', '42');
    appendSpy.mockRestore();
  });
});

describe('parseRetryAfter', () => {
  it('sekundy, data HTTP i śmieci', () => {
    expect(parseRetryAfter('15')).toBe(15);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('abc')).toBeUndefined();
    const future = new Date(Date.now() + 10_000).toUTCString();
    expect(parseRetryAfter(future)).toBeGreaterThanOrEqual(9);
  });
});
