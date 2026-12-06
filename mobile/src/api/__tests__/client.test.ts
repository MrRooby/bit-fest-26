import { ApiError, NetworkError, apiRequest, buildUrl, errorMessage, normalizeServerUrl } from '../client';

describe('normalizeServerUrl', () => {
  it.each([
    ['192.168.1.10:8000', 'http://192.168.1.10:8000'],
    ['  http://192.168.1.10:8000/  ', 'http://192.168.1.10:8000'],
    ['https://Bimity.example.org/api/', 'https://bimity.example.org'],
    ['http://serwer.lan:8000/bimity/api', 'http://serwer.lan:8000/bimity'],
    ['localhost', 'http://localhost'],
    ['http://[::1]:8000', 'http://[::1]:8000'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeServerUrl(input)).toBe(expected);
  });

  it.each(['', '   ', 'ftp://serwer', 'http://', 'http://zła nazwa', 'http://.lan'])('odrzuca %p', (input) => {
    expect(normalizeServerUrl(input)).toBeNull();
  });
});

describe('buildUrl', () => {
  it('pomija puste parametry i koduje wartości', () => {
    expect(buildUrl('http://s', '/api/components', { q: 'LM 7805', limit: 20, category: '', x: undefined })).toBe(
      'http://s/api/components?q=LM%207805&limit=20',
    );
  });
});

describe('errorMessage', () => {
  it('czyta oba formaty błędów backendu', () => {
    expect(errorMessage({ detail: 'Nie ma ogłoszenia.' })).toEqual({ message: 'Nie ma ogłoszenia.', code: null });
    expect(errorMessage({ error: 'ai_busy', message: 'Zajęte.' })).toEqual({ message: 'Zajęte.', code: 'ai_busy' });
    expect(errorMessage({ detail: [{ msg: 'a' }, { msg: 'b' }] }).message).toBe('a; b');
    expect(errorMessage('x').message).toBeNull();
  });
});

describe('apiRequest', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function mockFetch(status: number, body: string) {
    const fn = jest.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(body),
    });
    globalThis.fetch = fn as unknown as typeof fetch;
    return fn;
  }

  it('wysyła X-User i JSON, zwraca odpowiedź', async () => {
    const fn = mockFetch(201, '{"id":1}');
    const result = await apiRequest<{ id: number }>('http://s', '/api/users', {
      method: 'POST',
      json: { username: 'mrrooby' },
      username: 'mrrooby',
    });
    expect(result).toEqual({ id: 1 });
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe('http://s/api/users');
    expect(init.method).toBe('POST');
    expect(init.headers['X-User']).toBe('mrrooby');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"username":"mrrooby"}');
  });

  it('zamienia błąd backendu na ApiError', async () => {
    mockFetch(409, '{"detail":"Ten nick jest już zajęty."}');
    await expect(apiRequest('http://s', '/api/users')).rejects.toEqual(
      expect.objectContaining({ status: 409, message: 'Ten nick jest już zajęty.' }),
    );
  });

  it('daje domyślny komunikat, gdy ciało nie jest JSON-em', async () => {
    mockFetch(502, '<html>bad gateway</html>');
    const error: unknown = await apiRequest('http://s', '/api/server').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Błąd serwera. Spróbuj później.');
  });

  it('zwraca undefined dla 204', async () => {
    mockFetch(204, '');
    await expect(apiRequest('http://s', '/api/listings/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('zgłasza ApiError dla 200 OK z odpowiedzią niebędącą JSON-em', async () => {
    mockFetch(200, '<html><body>Expo</body></html>');
    await expect(apiRequest('http://s', '/api/users')).rejects.toEqual(
      expect.objectContaining({ status: 200, message: 'Nieprawidłowa odpowiedź serwera.' }),
    );
  });

  it('zamienia błąd sieci na NetworkError', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(apiRequest('http://s', '/api/server')).rejects.toBeInstanceOf(NetworkError);
  });
});
