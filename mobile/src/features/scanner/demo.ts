/**
 * Tryb przykładowy (jak „Test na zdjęciu demo” w wersji webowej): zdjęcie i ceny z SCREEN_PLAN.md,
 * bez wywołań API. Ekran oznacza go wyraźnie jako przykład.
 */
import { rankItems } from './logic';
import type { ScanItem, ScanPhoto, ScanResult } from './types';

export const DEMO_PHOTO: ScanPhoto = {
  source: require('../../../assets/scanner/demo_photo.jpg'),
  width: 1376,
  height: 768,
  localUri: null,
};

const demo = (key: string, name: string, detail: string, unitPrice: number, image: ScanItem['image']): ScanItem => ({
  key,
  name,
  detail,
  category: null,
  componentId: null,
  quantity: 1,
  confidence: null,
  bbox: null,
  origin: 'demo',
  unitPrice,
  image,
});

export function demoResult(): ScanResult {
  const items = [
    demo('gpu', 'Karta graficzna', 'GTX 1060', 280, require('../../../assets/scanner/gpu.jpg')),
    demo('cpu', 'Procesor', 'LGA1200', 190, require('../../../assets/scanner/cpu.jpg')),
    demo('ssd', 'Dysk SSD M.2 NVMe', 'NVMe 512 GB', 130, require('../../../assets/scanner/ssd.jpg')),
    demo('ram', 'Pamięć RAM DDR4', 'DDR4-3200', 110, require('../../../assets/scanner/ram.jpg')),
    demo('wifi', 'Karta Wi-Fi', 'PCIe', 35, require('../../../assets/scanner/wifi.jpg')),
    demo('fan', 'Wentylator 120 mm', 'PWM', 25, require('../../../assets/scanner/fan.jpg')),
    demo('sata', 'Kabel SATA', 'SATA III', 15, require('../../../assets/scanner/sata.jpg')),
  ];
  return {
    demo: true,
    scanType: 'device',
    photo: DEMO_PHOTO,
    summary: null,
    deviceTitle: null,
    deviceId: null,
    items: rankItems(items),
  };
}
