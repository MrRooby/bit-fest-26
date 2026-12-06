import type { IdentificationResponse } from '@/modules/camera/types';

import {
  applyPrices,
  captureErrorView,
  componentIds,
  cropLayout,
  deviceTitle,
  expectedItemsFromIdentification,
  itemsFromIdentification,
  listingParams,
  priceFromInfo,
  priceLabel,
  rankItems,
  scanContextFromResult,
  scanErrorView,
  splitForScene,
  summarize,
  verificationMeta,
} from '../logic';
import type { ScanItem } from '../types';

/** Przykład A z docs/vlm/api_contract.md. */
const PCB: IdentificationResponse = {
  summary: 'Płytka Arduino Uno R3 z mikrokontrolerem ATmega328P, konwerterem USB-UART i złączami I/O.',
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
      reusability_note: 'Warto odzyskać — popularny układ do projektów AVR.',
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
      bbox: { x: 0.61, y: 0.3, w: 0.04, h: 0.03 },
      matched_component_id: null,
      trust_points: null,
      trust_rank: null,
      doc_url: null,
      doc_source: null,
      smd_lookup_url: 'https://www.smdcode.net/en/smd-code/J3Y',
    },
  ],
};

/** Przykład B z kontraktu (urządzenie dopasowane w bazie). */
const DEVICE: IdentificationResponse = {
  summary: 'Router bezprzewodowy TP-Link TL-WR740N z jedną anteną zewnętrzną.',
  scan_type: 'device',
  prompt_version: 'v5',
  model: 'qwen3-vl:4b-instruct',
  device: {
    manufacturer: 'TP-Link',
    model: 'TL-WR740N',
    matched_device_id: 9,
    manufacturer_doc_url: 'https://www.tp-link.com/support/download/tl-wr740n/',
    trust_points: 110,
    trust_rank: 'verified',
    known_components: [
      {
        component_id: 55,
        part_number: 'AR9331',
        name: 'SoC Wi-Fi Qualcomm Atheros AR9331',
        manufacturer: 'Qualcomm Atheros',
        category: 'układ scalony',
        quantity: 1,
        trust_points: 100,
      },
    ],
  },
  detections: [
    {
      category: 'układ scalony',
      name: 'Procesor sieciowy i moduł Wi-Fi',
      manufacturer: null,
      part_number: null,
      package_type: 'BGA',
      ocr_marking: null,
      function_description: 'Obsługuje transmisję bezprzewodową i przełączanie pakietów.',
      reusability_note: 'Możliwy odzysk stabilizatorów, złączy i anteny z wnętrza obudowy.',
      confidence: 0.6,
      bbox: null,
      matched_component_id: null,
      trust_points: null,
      trust_rank: null,
      doc_url: null,
      doc_source: null,
      smd_lookup_url: null,
    },
  ],
};

const item = (key: string, unitPrice: number | null, extra: Partial<ScanItem> = {}): ScanItem => ({
  key,
  name: key,
  detail: null,
  category: null,
  componentId: null,
  quantity: 1,
  confidence: null,
  bbox: null,
  origin: 'detected',
  unitPrice,
  ...extra,
});

describe('itemsFromIdentification', () => {
  it('zamienia wykrycia na części (przykład A)', () => {
    const items = itemsFromIdentification(PCB);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ name: 'Mikrokontroler ATmega328P', detail: 'ATMEGA328P-PU', componentId: 42, origin: 'detected' });
    expect(items[1]).toMatchObject({ detail: 'J3Y', componentId: null });
  });

  it('dokłada znane komponenty dopasowanego urządzenia (przykład B)', () => {
    const items = itemsFromIdentification(DEVICE);
    expect(items.map((i) => i.origin)).toEqual(['detected', 'known']);
    expect(items[1]).toMatchObject({ componentId: 55, detail: 'AR9331', quantity: 1 });
    expect(componentIds(items)).toEqual([55]);
  });

  it('nie dubluje komponentu wykrytego i znanego z bazy', () => {
    const response: IdentificationResponse = {
      ...DEVICE,
      detections: [{ ...DEVICE.detections[0], matched_component_id: 55 }],
    };
    expect(itemsFromIdentification(response)).toHaveLength(1);
  });

  it('kopiuje weryfikację, kandydatów, opisy i linki dokumentacji', () => {
    const response: IdentificationResponse = {
      ...PCB,
      detections: [
        {
          ...PCB.detections[0],
          verification: 'confirmed',
        },
        {
          ...PCB.detections[1],
          verification: 'candidate',
          candidates: [
            {
              id: 77,
              part_number: 'S8050',
              name: 'Tranzystor NPN S8050',
              manufacturer: 'CJ',
              category: 'tranzystor',
              trust_points: 40,
              match_reason: 'ocr_marking',
            },
          ],
        },
      ],
    };
    const items = itemsFromIdentification(response);
    expect(items[0]).toMatchObject({
      verification: 'confirmed',
      functionDescription: 'Główny mikrokontroler wykonujący program użytkownika.',
      reusabilityNote: 'Warto odzyskać — popularny układ do projektów AVR.',
      docUrl: 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega328P.pdf',
      smdLookupUrl: null,
    });
    expect(items[1]).toMatchObject({
      verification: 'candidate',
      smdLookupUrl: 'https://www.smdcode.net/en/smd-code/J3Y',
    });
    expect(items[1].candidates).toHaveLength(1);
    expect(items[1].candidates?.[0].id).toBe(77);
  });
});

describe('expectedItemsFromIdentification', () => {
  it('mapuje expected_components z pominięciem wykrytych i znanych', () => {
    const response: IdentificationResponse = {
      ...DEVICE,
      detections: [{ ...DEVICE.detections[0], matched_component_id: 101 }],
      device: {
        ...DEVICE.device,
        expected_components: [
          {
            component_id: 55,
            part_number: 'AR9331',
            name: 'SoC Wi-Fi Qualcomm Atheros AR9331',
            manufacturer: 'Qualcomm Atheros',
            category: 'układ scalony',
            quantity: 1,
            trust_points: 100,
          },
          {
            component_id: 101,
            part_number: 'LM1117',
            name: 'Stabilizator LDO 3.3V',
            manufacturer: 'TI',
            category: 'układ scalony',
            quantity: 1,
            trust_points: 80,
          },
          {
            component_id: 102,
            part_number: 'W25Q32',
            name: 'Pamięć Flash SPI 32Mb',
            manufacturer: 'Winbond',
            category: 'pamięć',
            quantity: 2,
            trust_points: 60,
          },
          {
            component_id: 102,
            part_number: 'W25Q32',
            name: 'Duplikat',
            manufacturer: 'Winbond',
            category: 'pamięć',
            quantity: 1,
            trust_points: 60,
          },
        ],
      },
    };
    const expected = expectedItemsFromIdentification(response);
    expect(expected).toHaveLength(1);
    expect(expected[0]).toMatchObject({
      key: 'e102',
      componentId: 102,
      detail: 'W25Q32',
      quantity: 2,
      origin: 'expected',
      unitPrice: null,
    });
  });
});

describe('verificationMeta i scanContextFromResult', () => {
  it('zwraca etykiety i tony dla statusów weryfikacji', () => {
    expect(verificationMeta('confirmed')).toEqual({ label: 'Potwierdzony', tone: 'good' });
    expect(verificationMeta('candidate')).toEqual({ label: 'Kandydat', tone: 'default' });
    expect(verificationMeta('visual_only')).toEqual({ label: 'Tylko wizualnie', tone: 'warn' });
    expect(verificationMeta('generic')).toEqual({ label: 'Ogólny', tone: 'default' });
    expect(verificationMeta(undefined)).toBeNull();
  });

  it('buduje scan_context z unikalnymi oznaczeniami i limitem 12', () => {
    const items = Array.from({ length: 15 }, (_, idx) =>
      item(`k${idx}`, null, {
        detail: idx === 1 ? 'PART-0' : idx === 2 ? '   ' : `PART-${idx}`,
        verification: 'confirmed',
      }),
    );
    const ctx = scanContextFromResult({
      deviceId: 9,
      deviceTitle: 'TP-Link TL-WR740N',
      summary: 'Router Wi-Fi',
      items,
    });
    expect(ctx.device_id).toBe(9);
    expect(ctx.device_name).toBe('TP-Link TL-WR740N');
    expect(ctx.summary).toBe('Router Wi-Fi');
    expect(ctx.part_numbers).toHaveLength(12);
    expect(ctx.part_numbers?.[0]).toBe('PART-0');
    expect(new Set(ctx.part_numbers).size).toBe(12);
  });

  it('priorytetyzuje confirmed i candidate, ale przekazuje też pozostałe oznaczenia oraz pełne detected_items i expected_items', () => {
    const ctx = scanContextFromResult({
      scanType: 'pcb',
      deviceId: null,
      deviceTitle: 'Płytka testowa',
      summary: 'Płytka zasilacza',
      items: [
        item('Tranzystor SMD', null, { detail: 'XB8O89', verification: 'visual_only' }),
        item('Kondensator', null, { detail: 'kondensator', verification: 'generic', category: 'pasywne' }),
        item('Mikrokontroler', null, {
          detail: 'ATMEGA328P',
          verification: 'confirmed',
          componentId: 42,
          functionDescription: 'Główny MCU',
          reusabilityNote: 'Warto wylutować',
        }),
        item('Konwerter', null, { detail: 'CH340G', verification: 'candidate', origin: 'known', quantity: 2 }),
        item('Stabilizator', null, { detail: 'LM7805' }),
      ],
      expectedItems: [
        item('Dioda Zenera', null, { detail: '1N4733A', origin: 'expected', componentId: 99, quantity: 3 }),
      ],
    });
    expect(ctx.scan_type).toBe('pcb');
    expect(ctx.part_numbers).toEqual(['ATMEGA328P', 'CH340G', 'XB8O89', 'kondensator', 'LM7805']);
    expect(ctx.detected_items).toHaveLength(5);
    expect(ctx.detected_items?.[2]).toMatchObject({
      name: 'Mikrokontroler',
      detail: 'ATMEGA328P',
      verification: 'confirmed',
      component_id: 42,
      function_description: 'Główny MCU',
      reusability_note: 'Warto wylutować',
      origin: 'detected',
    });
    expect(ctx.detected_items?.[3]).toMatchObject({
      name: 'Konwerter',
      quantity: 2,
      origin: 'known',
      verification: 'candidate',
    });
    expect(ctx.expected_items).toEqual([
      {
        name: 'Dioda Zenera',
        detail: '1N4733A',
        category: null,
        quantity: 3,
        verification: null,
        component_id: 99,
        function_description: null,
        reusability_note: null,
        origin: 'expected',
      },
    ]);
  });

  it('przycina zbyt długie oznaczenia do 80 znaków', () => {
    const ctx = scanContextFromResult({
      deviceId: null,
      deviceTitle: null,
      summary: null,
      items: [item('a', null, { detail: 'X'.repeat(200), verification: 'confirmed' })],
    });
    expect(ctx.part_numbers).toEqual(['X'.repeat(80)]);
    expect(ctx.detected_items?.[0].detail).toBe('X'.repeat(80));
  });
});

describe('ceny i ranking', () => {
  it('mediana z odpowiedzi /api/prices (brak = brak wyceny)', () => {
    const period = (median_price: number | null) => ({ median_price, sales_count: 1, computed_at: '2026-01-01T00:00:00' });
    expect(priceFromInfo({ medians: { week: null, month: null, all: null } })).toBeNull();
    expect(priceFromInfo({ medians: { week: period(5), month: null, all: period(12) } })).toBe(12);
    expect(priceFromInfo(null)).toBeNull();
  });

  it('przypisuje ceny po component_id', () => {
    const items = applyPrices(itemsFromIdentification(PCB), new Map([[42, 18.5]]));
    expect(items[0].unitPrice).toBe(18.5);
    expect(items[1].unitPrice).toBeNull();
  });

  it('od najcenniejszych, bez wyceny na końcu wg pewności', () => {
    const ranked = rankItems([
      item('a', null, { confidence: 0.2 }),
      item('b', 10),
      item('c', 5, { quantity: 3 }),
      item('d', null, { confidence: 0.9 }),
    ]);
    expect(ranked.map((i) => i.key)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('cztery do narożników, reszta do worka', () => {
    const { top, extras } = splitForScene([1, 2, 3, 4, 5, 6]);
    expect(top).toEqual([1, 2, 3, 4]);
    expect(extras).toEqual([5, 6]);
  });

  it('podsumowanie liczy wartość tylko z wycenionych', () => {
    expect(summarize([item('a', 10, { quantity: 2 }), item('b', null), item('c', 2.5)])).toEqual({
      count: 4,
      total: 22.5,
      pricedCount: 2,
      unpricedCount: 1,
    });
    expect(summarize([item('a', null)]).total).toBeNull();
  });

  it('etykieta ceny', () => {
    expect(priceLabel(null)).toBe('brak wyceny');
    expect(priceLabel(279.6)).toBe('~280 zł');
  });
});

describe('listingParams', () => {
  it('urządzenie z bazy: device_id i nazwa', () => {
    const items = itemsFromIdentification(DEVICE);
    expect(listingParams({ deviceTitle: deviceTitle(DEVICE.device), deviceId: 9, items })).toEqual({
      type: 'sell',
      title: 'TP-Link TL-WR740N',
      device_id: '9',
    });
  });

  it('bez urządzenia: najcenniejszy dopasowany komponent', () => {
    const items = [item('x', 30), item('y', 10, { componentId: 42 }), item('z', 5, { componentId: 7 })];
    expect(listingParams({ deviceTitle: null, deviceId: null, items })).toEqual({
      type: 'sell',
      title: 'Części z odzysku (3 szt.)',
      component_id: '42',
    });
  });

  it('jedna część: jej nazwa', () => {
    expect(listingParams({ deviceTitle: null, deviceId: null, items: [item('Zasilacz', null)] }).title).toBe('Zasilacz');
  });

  it('deviceTitle pomija puste pola', () => {
    expect(deviceTitle({ manufacturer: null, model: ' ' })).toBeNull();
    expect(deviceTitle({ manufacturer: 'Arduino', model: null })).toBe('Arduino');
  });
});

describe('cropLayout', () => {
  it('ramka wypełnia okienko (cover) i jest wyśrodkowana', () => {
    const crop = cropLayout({ x: 0.5, y: 0.5, w: 0.25, h: 0.25 }, { width: 400, height: 400 }, { width: 100, height: 100 })!;
    expect(crop.width).toBe(400);
    expect(crop.left).toBe(-200);
    expect(crop.top).toBe(-200);
  });

  it('niekwadratowa ramka: przycięcie dłuższego boku', () => {
    const crop = cropLayout({ x: 0, y: 0, w: 0.5, h: 0.25 }, { width: 400, height: 400 }, { width: 100, height: 100 })!;
    // Region 200×100 → skala 1 (wysokość decyduje), nadmiar szerokości 100 px rozłożony po bokach.
    expect(crop.width).toBe(400);
    expect(crop.left).toBe(-50);
    expect(crop.top).toBe(0);
  });

  it('zła geometria: brak wycinka', () => {
    expect(cropLayout({ x: 0, y: 0, w: 1, h: 1 }, { width: 0, height: 10 }, { width: 10, height: 10 })).toBeNull();
  });
});

describe('komunikaty błędów', () => {
  it('413 i 415: komunikat z serwera bez tłumaczenia, bez ponowienia', () => {
    expect(scanErrorView({ kind: 'too_large', status: 413, message: 'Plik za duży.' })).toMatchObject({
      text: 'Plik za duży.',
      raw: true,
      retryable: false,
    });
    expect(scanErrorView({ kind: 'unsupported', status: 415 })).toMatchObject({ raw: false, retryable: false });
  });

  it('429 i 503 ai_busy: odczekanie Retry-After', () => {
    expect(scanErrorView({ kind: 'rate_limited', status: 429, retryAfterSec: 20 })).toMatchObject({
      retryable: true,
      retryAfterSec: 20,
    });
    expect(scanErrorView({ kind: 'ai_busy', status: 503 })).toMatchObject({ retryable: true, retryAfterSec: null });
  });

  it('503 ai_disabled: wymaga serwera z AI', () => {
    expect(scanErrorView({ kind: 'ai_disabled', status: 503 })).toMatchObject({ disabled: true, retryable: false });
  });

  it('502 i 504: ponowienie', () => {
    expect(scanErrorView({ kind: 'ai_upstream', status: 502 })?.retryable).toBe(true);
    expect(scanErrorView({ kind: 'ai_timeout', status: 504 })?.retryable).toBe(true);
  });

  it('anulowanie bez komunikatu', () => {
    expect(scanErrorView({ kind: 'cancelled' })).toBeNull();
    expect(captureErrorView({ kind: 'cancelled' })).toBeNull();
  });

  it('brak uprawnień: ustawienia tylko, gdy system już nie zapyta', () => {
    expect(captureErrorView({ kind: 'permission_denied', canAskAgain: false })?.openSettings).toBe(true);
    expect(captureErrorView({ kind: 'permission_denied', canAskAgain: true })?.openSettings).toBe(false);
  });

  it('błąd aparatu lub galerii zwraca czytelny komunikat', () => {
    expect(captureErrorView({ kind: 'error', code: 'picker_failed', message: 'ImageCaptureFailed' })).toEqual({
      text: 'Nie udało się zrobić ani wybrać zdjęcia. Spróbuj ponownie.',
      openSettings: false,
    });
  });
});
