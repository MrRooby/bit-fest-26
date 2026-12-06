/** Typy skanera z kaczką i workiem. Dane wejściowe: `IdentificationResponse` z docs/vlm/api_contract.md. */
import type { ImageSourcePropType } from 'react-native';

import type { BBox, ComponentCandidate, ScanType, VerificationStatus } from '@/modules/camera/types';

/** Zdjęcie na scenie: z aparatu (plik w telefonie) albo przykładowe z paczki aplikacji. */
export type ScanPhoto = {
  source: ImageSourcePropType;
  width: number;
  height: number;
  /** `file://` zdjęcia z aparatu; `null` dla zdjęcia przykładowego. */
  localUri: string | null;
};

export type ScanItem = {
  key: string;
  name: string;
  /** Oznaczenie katalogowe albo napis z obudowy. */
  detail: string | null;
  category: string | null;
  componentId: number | null;
  quantity: number;
  confidence: number | null;
  bbox: BBox | null;
  /** detected = z VLM, known = komponent urządzenia z bazy, expected = spodziewany w urządzeniu, demo = przykład. */
  origin: 'detected' | 'known' | 'expected' | 'demo';
  /** Mediana ceny za sztukę; `null` = brak wyceny. */
  unitPrice: number | null;
  verification?: VerificationStatus;
  candidates?: ComponentCandidate[];
  functionDescription?: string | null;
  reusabilityNote?: string | null;
  docUrl?: string | null;
  smdLookupUrl?: string | null;
  /** Zdjęcie części w trybie przykładowym. */
  image?: ImageSourcePropType;
};

export type ScanResult = {
  demo: boolean;
  scanType: ScanType;
  photo: ScanPhoto;
  /** Opis z VLM (`summary`). */
  summary: string | null;
  deviceTitle: string | null;
  deviceId: number | null;
  /** Od najcenniejszych. */
  items: ScanItem[];
  /** Komponenty spodziewane w dopasowanym urządzeniu, których VLM nie wykrył. */
  expectedItems?: ScanItem[];
};
