import {
  buildHistory,
  charsLeft,
  classifyAskError,
  DEFAULT_STARTER_PROMPTS,
  questionError,
  SCAN_STARTER_PROMPTS,
  scanContextSubtitle,
  scanContextTitle,
  scanWelcomeMessage,
  sourceHref,
  starterPrompts,
  talkDurationMs,
  welcomeMessage,
  WELCOME_TEXT,
} from '../logic';
import {
  clearPendingScanContext,
  consumePendingScanContext,
  getPendingScanContext,
  setPendingScanContext,
} from '../scanContextStore';
import type { ChatMessage, DuckChatContext } from '../types';

const user = (id: string, text: string, failed = false): ChatMessage => ({ id, role: 'user', text, failed });
const duck = (id: string, text: string): ChatMessage => ({ id, role: 'assistant', text });

describe('buildHistory', () => {
  it('pomija powitanie i pytania bez odpowiedzi; zaczyna od user, kończy na assistant', () => {
    const messages = [welcomeMessage(), user('1', 'Cześć'), duck('2', 'Kwa!'), user('3', 'Bez odpowiedzi', true), user('4', 'ESP32?'), duck('5', 'Tak.')];
    const history = buildHistory(messages);
    expect(history).toEqual([
      { role: 'user', content: 'Cześć' },
      { role: 'assistant', content: 'Kwa!' },
      { role: 'user', content: 'ESP32?' },
      { role: 'assistant', content: 'Tak.' },
    ]);
  });

  it('bierze tylko ostatnie pełne pary', () => {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 10; i++) messages.push(user(`u${i}`, `q${i}`), duck(`a${i}`, `a${i}`));
    const history = buildHistory(messages, 4);
    expect(history.map((t) => t.content)).toEqual(['q8', 'a8', 'q9', 'a9']);
  });

  it('pomija niezakończone pytanie na końcu i puste treści', () => {
    expect(buildHistory([user('1', 'q'), duck('2', '  '), user('3', 'r')])).toEqual([]);
  });

  it('przycina element do 8000 znaków', () => {
    const history = buildHistory([user('1', 'x'.repeat(9000)), duck('2', 'ok')]);
    expect(history[0].content).toHaveLength(8000);
  });
});

describe('pytanie', () => {
  it('waliduje pustą i za długą treść po obcięciu spacji', () => {
    expect(questionError('   ', 10)).toBe('Wpisz pytanie.');
    expect(questionError('  abc  ', 3)).toBeNull();
    expect(questionError('abcd', 3)).toContain('3');
  });

  it('licznik znaków od 80% limitu', () => {
    expect(charsLeft('abc', 10)).toBeNull();
    expect(charsLeft('abcdefgh', 10)).toBe(2);
    expect(charsLeft('abcdefghijkl', 10)).toBe(-2);
  });
});

describe('sourceHref', () => {
  it('prowadzi do ekranów aplikacji', () => {
    expect(sourceHref({ type: 'component', id: 4 })).toBe('/component/4');
    expect(sourceHref({ type: 'device', id: 42 })).toBe('/device/42');
    expect(sourceHref({ type: 'instruction', id: 7 })).toBe('/instruction/7');
    expect(sourceHref({ type: 'inventory_item', id: 3 })).toBe('/stock/3');
    expect(sourceHref({ type: 'device', id: 0 })).toBeNull();
  });
});

describe('classifyAskError (tabela błędów kontraktu)', () => {
  const err = (status: number | null, code: string | null, message: string | null = null, retryAfterSec: number | null = null) =>
    classifyAskError({ status, code, message, retryAfterSec });

  it('429: ponowienie po Retry-After, komunikat z serwera bez tłumaczenia', () => {
    const f = err(429, 'rate_limited', 'Za dużo zapytań.', 12);
    expect(f).toMatchObject({ text: 'Za dużo zapytań.', raw: true, retry: true, retryAfterSec: 12, disabled: false });
  });

  it('503 assistant_busy bez nagłówka: ok. 5 s', () => {
    expect(err(503, 'assistant_busy', 'Zajęte')).toMatchObject({ retry: true, retryAfterSec: 5 });
  });

  it('503 assistant_disabled: odśwież status, bez ponowienia', () => {
    expect(err(503, 'assistant_disabled', 'Wyłączony')).toMatchObject({ disabled: true, retry: false });
  });

  it('422 i 404 user_not_found: bez ponowienia', () => {
    expect(err(422, 'validation_error', 'Za długie')).toMatchObject({ retry: false, raw: true });
    expect(err(404, 'user_not_found', 'Nie ma')).toMatchObject({ retry: false, disabled: false });
  });

  it('404 bez kodu: serwer bez asystenta', () => {
    expect(err(404, null)).toMatchObject({ disabled: true, raw: false });
  });

  it('502 i 504: ponowienie ręczne', () => {
    expect(err(502, 'assistant_upstream_error', 'Błąd')).toMatchObject({ retry: true, retryAfterSec: null });
    expect(err(504, 'assistant_timeout', null)).toMatchObject({ retry: true, raw: false });
  });

  it('brak odpowiedzi serwera', () => {
    expect(classifyAskError({ status: null, code: null, message: null, retryAfterSec: null, timedOut: true }).text).toContain('na czas');
    expect(err(null, null).text).toBe('Brak połączenia z serwerem.');
  });
});

describe('różne', () => {
  it('powitanie z projektu', () => {
    expect(welcomeMessage()).toMatchObject({ role: 'assistant', welcome: true, text: WELCOME_TEXT });
  });

  it('czas mówienia w granicach', () => {
    expect(talkDurationMs('a')).toBe(1200);
    expect(talkDurationMs('a'.repeat(1000))).toBe(6000);
  });
});

describe('kontekst skanu w asystencie i scanContextStore', () => {
  const scanCtx: DuckChatContext = {
    label: 'Arduino Uno R3',
    deviceId: 5,
    scanContext: {
      scan_type: 'pcb',
      device_id: 5,
      device_name: 'Arduino Uno R3',
      part_numbers: ['ATMEGA328P-PU', 'CH340G'],
      detected_items: [
        { name: 'Mikrokontroler ATmega328P', detail: 'ATMEGA328P-PU', verification: 'confirmed' },
        { name: 'Konwerter USB-UART', detail: 'CH340G', verification: 'candidate' },
        { name: 'Tranzystor SMD', detail: 'J3Y', verification: 'visual_only' },
      ],
    },
  };

  it('buduje tytuł, podtytuł, powitanie i podpowiedzi dla skanu', () => {
    expect(scanContextTitle(scanCtx)).toBe('Arduino Uno R3');
    expect(scanContextSubtitle(scanCtx)).toBe(
      'Wykryto 3 elementy: Mikrokontroler ATmega328P (ATMEGA328P-PU), Konwerter USB-UART (CH340G), Tranzystor SMD (J3Y)',
    );
    expect(scanWelcomeMessage(scanCtx)).toMatchObject({
      id: 'welcome',
      role: 'assistant',
      welcome: true,
      text: 'Widzę wynik skanu (Arduino Uno R3) — wykryto 3 elementy. O co chcesz zapytać?',
    });
    expect(starterPrompts(scanCtx)).toEqual(SCAN_STARTER_PROMPTS);
    expect(starterPrompts(null)).toEqual(DEFAULT_STARTER_PROMPTS);
    expect(scanWelcomeMessage(null).text).toBe(WELCOME_TEXT);
  });

  it('przechowuje i konsumuje kontekst w scanContextStore', () => {
    clearPendingScanContext();
    expect(getPendingScanContext()).toBeNull();
    setPendingScanContext(scanCtx);
    expect(getPendingScanContext()).toBe(scanCtx);
    expect(consumePendingScanContext()).toBe(scanCtx);
    expect(getPendingScanContext()).toBeNull();
  });
});
