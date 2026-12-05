# API Contract — Moduł identyfikacji VLM (`/api/identification`)

Kontrakt HTTP dla backendu FastAPI i aplikacji mobilnej React Native, spójny z implementacją w `backend/app/modules/identification/router.py`, `schemas.py` oraz `catalog.py`.

---

## Informacje ogólne

- **Prefiks ścieżek:** `/api/identification`
- **Autoryzacja:** brak (endpointy otwarte; nie wymagają nagłówka `Authorization` w obecnej wersji).
- **Format błędów:** wszystkie błędy modułu zwracają JSON o strukturze:
  ```json
  {
    "error": "<kod_bledu>",
    "message": "<czytelny_komunikat_po_polsku>"
  }
  ```

---

## 1. `GET /api/identification/status`

Sprawdza dostępność asystenta wizyjnego na danym serwerze oraz jego limity i typ dostawcy. Aplikacja mobilna powinna wywołać ten endpoint przed pokazaniem ekranu skanera.

### Odpowiedź `200 OK`

| Pole | Typ | Opis |
|---|---|---|
| `enabled` | `boolean` | Czy rozpoznawanie VLM jest włączone na tym serwerze. |
| `scan_types` | `("pcb" \| "device")[]` | Lista obsługiwanych trybów analizy (zawsze `["pcb", "device"]`). |
| `max_image_mb` | `integer` (>= 1) | Maksymalny dopuszczalny rozmiar przesyłanego pliku w MB. |
| `provider_type` | `"local" \| "cloud"` | Czy główny model działa lokalnie (np. Ollama na serwerze), czy w chmurze (NIM/OpenRouter/Gemini) — pod komunikat prywatności w UI. |

#### Przykłady odpowiedzi `200 OK`

Serwer bez AI (`IDENTIFICATION_ENABLED=false`):
```json
{
  "enabled": false,
  "scan_types": ["pcb", "device"],
  "max_image_mb": 10,
  "provider_type": "local"
}
```

Serwer z chmurowym VLM:
```json
{
  "enabled": true,
  "scan_types": ["pcb", "device"],
  "max_image_mb": 10,
  "provider_type": "cloud"
}
```

---

## 2. `POST /api/identification/identify`

Analizuje przesłane zdjęcie płytki PCB lub urządzenia elektronicznego, usuwa metadane EXIF i skaluje obraz w pamięci (bez zapisu na dysku), wywołuje model VLM oraz dopasowuje rozpoznane elementy do katalogu MariaDB (tylko odczyt).

### Żądanie (`multipart/form-data`)

| Pole | Wymagane | Typ / Wartości | Opis |
|---|---|---|---|
| `file` | tak | binary (`image/jpeg`, `image/png`, `image/webp`) | Plik zdjęcia. Maksymalny rozmiar: `max_image_mb` MB (domyślnie `10 MB`). |
| `scan_type` | nie | `"pcb"` \| `"device"` | Tryb skanowania (domyślnie `"pcb"`). |

---

### Odpowiedź `200 OK` (`IdentificationResponse`)

| Pole | Typ | Nullable | Opis |
|---|---|---|---|
| `summary` | `string` | nie | Krótki opis płytki lub urządzenia po polsku (1–2 zdania). |
| `scan_type` | `"pcb" \| "device"` | nie | Tryb użyty podczas analizy. |
| `prompt_version` | `string` | nie | Wersja promptu użyta do analizy (np. `"v8"`). |
| `model` | `string` | nie | Identyfikator modelu VLM użytego do analizy (głównego lub zapasowego). |
| `device` | `IdentifiedDevice` | nie | Rozpoznane urządzenie i jego znane podzespoły z bazy. |
| `detections` | `IdentifiedDetection[]` | nie | Lista wykrytych lub spodziewanych komponentów (może być `[]`). |

#### Obiekt `IdentifiedDevice`

| Pole | Typ | Nullable | Opis |
|---|---|---|---|
| `manufacturer` | `string` | tak | Producent urządzenia (znormalizowany z tabeli `devices`, jeśli dopasowano). |
| `model` | `string` | tak | Model urządzenia (znormalizowany z `devices`, jeśli dopasowano). |
| `matched_device_id` | `integer` | tak | `devices.id`, jeśli znaleziono po `(manufacturer, model)` lub `device_trade_names`. |
| `manufacturer_doc_url` | `string` | tak | Link do dokumentacji producenta z `devices.manufacturer_doc_url`. |
| `trust_points` | `integer` | tak | Suma wag głosów (`devices.trust_points`, `null` gdy brak dopasowania w DB). |
| `trust_rank` | `"new" \| "confirmed" \| "trusted" \| "verified"` | tak | Ranga zaufania wyliczona z `trust_points` (`null`, gdy brak dopasowania w DB). |
| `known_components` | `KnownDeviceComponent[]` | nie | Komponenty powiązane z urządzeniem w `device_components` (pusta lista `[]`, gdy brak dopasowania). |
| `expected_components` | `KnownDeviceComponent[]` | nie | Komponenty z `known_components`, które nie zostały jeszcze potwierdzone w `detections` (pod sekcję „W tym urządzeniu wg bazy”). |

#### Obiekt `KnownDeviceComponent`

| Pole | Typ | Nullable | Opis |
|---|---|---|---|
| `component_id` | `integer` | nie | `components.id` z MariaDB. |
| `part_number` | `string` | nie | Oznaczenie katalogowe komponentu (np. `"AR9331"`). |
| `name` | `string` | nie | Nazwa komponentu w katalogu. |
| `manufacturer` | `string` | tak | Producent komponentu. |
| `category` | `string` | tak | Kategoria komponentu w katalogu. |
| `quantity` | `integer` (>= 1) | nie | Liczba sztuk danego komponentu w urządzeniu (`device_components.quantity`). |
| `trust_points` | `integer` | nie | Suma wag głosów komponentu w bazie (`components.trust_points`). |

#### Obiekt `IdentifiedDetection`

| Pole | Typ | Nullable | Opis |
|---|---|---|---|
| `category` | `string` | nie | Kategoria elementu po polsku ze słownika w `DB.md` (np. `"układ scalony"`, `"mikrokontroler"`, `"zasilanie"`, `"kondensator"`, `"złącze"`). |
| `name` | `string` | nie | Czytelna nazwa komponentu po polsku. |
| `manufacturer` | `string` | tak | Producent komponentu, jeśli odczytany lub pewny. |
| `part_number` | `string` | tak | Dokładne oznaczenie katalogowe odczytane z obudowy (może służyć do wstępnego wypełnienia formularza). |
| `package_type` | `string` | tak | Typ obudowy (np. `"SOIC-8"`, `"QFP-48"`, `"TO-220"`, `"SMD"`, `"THT"`). |
| `ocr_marking` | `string` | tak | Surowy napis odczytany z obudowy elementu. |
| `function_description` | `string` | nie | Krótki opis funkcji elementu w układzie po polsku. |
| `reusability_note` | `string` | tak | Wskazówka dotycząca wartości i przydatności odzysku. |
| `confidence` | `number` (`0.0..1.0`) | nie | Pewność predykcji modelu VLM. |
| `bbox` | `BBox` | tak | Ramka na obrazie po `exif_transpose` (zawsze `null` dla niewidocznych komponentów w trybie `device`). |
| `matched_component_id` | `integer` | tak | `components.id` najlepszego trafienia w MariaDB (`trust_points DESC, id ASC`), albo `null`. |
| `trust_points` | `integer` | tak | `components.trust_points` dla dopasowanego rekordu (`null`, gdy brak w DB). |
| `trust_rank` | `"new" \| "confirmed" \| "trusted" \| "verified"` | tak | Ranga zaufania wyliczona z `trust_points` (`null`, gdy brak w DB). |
| `doc_url` | `string` | tak | Najlepszy link do dokumentacji wg priorytetu `PLAN.md` (`manufacturer` → `alldatasheet` → `alldatasheet_search`). |
| `doc_source` | `"manufacturer" \| "alldatasheet" \| "alldatasheet_search"` | tak | Źródło `doc_url` (`null`, gdy brak `doc_url`). |
| `smd_lookup_url` | `string` | tak | Deterministyczny link do `smdcode.net` dla krótkich kodów SMD (2–4 znaki), gdy brak pełnego `part_number`. |
| `verification` | `"confirmed" \| "candidate" \| "visual_only" \| "generic"` | nie | Status weryfikacji elementu względem bazy danych (`confirmed` — jednoznaczne trafienie, `candidate` — kandydaci z bazy, `visual_only` — widoczny na zdjęciu bez trafienia w DB, `generic` — bez `bbox` i bez OCR). |
| `candidates` | `ComponentCandidate[]` | nie | Lista do 3 kandydatów z bazy przy `verification="candidate"` (w pozostałych przypadkach `[]`). |

#### Obiekt `ComponentCandidate`

| Pole | Typ | Nullable | Opis |
|---|---|---|---|
| `id` | `integer` | nie | `components.id` kandydata w MariaDB. |
| `part_number` | `string` | nie | Oznaczenie katalogowe kandydata. |
| `name` | `string` | nie | Nazwa komponentu w katalogu. |
| `manufacturer` | `string` | tak | Producent komponentu. |
| `category` | `string` | tak | Kategoria komponentu w katalogu. |
| `trust_points` | `integer` | nie | Suma wag głosów kandydata (`components.trust_points`). |
| `match_reason` | `string` | nie | Powód dopasowania (np. `"fuzzy_part_match"`, `"device_bom_category"`). |

#### Obiekt `BBox`

Współrzędne znormalizowane do przedziału `[0.0 .. 1.0]` względem wymiarów obrazu po korekcji orientacji EXIF:
```json
{
  "x": 0.32,
  "y": 0.45,
  "w": 0.12,
  "h": 0.08
}
```
- `x`, `y` — lewy górny róg ramki (`0.0` = lewa/górna krawędź).
- `w`, `h` — szerokość i wysokość ramki (`> 0.0`, przycięte do granic `1.0`).

---

### Przykłady odpowiedzi `200 OK`

#### Przykład A: `scan_type="pcb"`
```json
{
  "summary": "Płytka Arduino Uno R3 z mikrokontrolerem ATmega328P, konwerterem USB-UART i złączami I/O.",
  "scan_type": "pcb",
  "prompt_version": "v8",
  "model": "qwen3-vl:4b-instruct",
  "device": {
    "manufacturer": "Arduino",
    "model": "Uno R3",
    "matched_device_id": null,
    "manufacturer_doc_url": null,
    "trust_points": null,
    "trust_rank": null,
    "known_components": [],
    "expected_components": []
  },
  "detections": [
    {
      "category": "mikrokontroler",
      "name": "Mikrokontroler ATmega328P",
      "manufacturer": "Microchip Technology",
      "part_number": "ATMEGA328P-PU",
      "package_type": "DIP-28",
      "ocr_marking": "ATMEGA328P-PU",
      "function_description": "Główny mikrokontroler wykonujący program użytkownika.",
      "reusability_note": "Warto odzyskać — popularny układ do projektów AVR.",
      "confidence": 0.95,
      "bbox": {"x": 0.34, "y": 0.48, "w": 0.18, "h": 0.11},
      "matched_component_id": 42,
      "trust_points": 120,
      "trust_rank": "verified",
      "doc_url": "https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega328P.pdf",
      "doc_source": "manufacturer",
      "smd_lookup_url": null,
      "verification": "confirmed",
      "candidates": []
    },
    {
      "category": "tranzystor",
      "name": "Tranzystor SMD",
      "manufacturer": null,
      "part_number": null,
      "package_type": "SOT-23",
      "ocr_marking": "J3Y",
      "function_description": "Tranzystor przełączający NPN małej mocy.",
      "reusability_note": null,
      "confidence": 0.62,
      "bbox": {"x": 0.61, "y": 0.30, "w": 0.04, "h": 0.03},
      "matched_component_id": null,
      "trust_points": null,
      "trust_rank": null,
      "doc_url": null,
      "doc_source": null,
      "smd_lookup_url": "https://www.smdcode.net/en/smd-code/J3Y",
      "verification": "visual_only",
      "candidates": []
    }
  ]
}
```

#### Przykład B: `scan_type="device"` (z dopasowaniem w MariaDB)
```json
{
  "summary": "Router bezprzewodowy TP-Link TL-WR740N z jedną anteną zewnętrzną.",
  "scan_type": "device",
  "prompt_version": "v8",
  "model": "qwen3-vl:4b-instruct",
  "device": {
    "manufacturer": "TP-Link",
    "model": "TL-WR740N",
    "matched_device_id": 9,
    "manufacturer_doc_url": "https://www.tp-link.com/support/download/tl-wr740n/",
    "trust_points": 110,
    "trust_rank": "verified",
    "known_components": [
      {
        "component_id": 55,
        "part_number": "AR9331",
        "name": "SoC Wi-Fi Qualcomm Atheros AR9331",
        "manufacturer": "Qualcomm Atheros",
        "category": "układ scalony",
        "quantity": 1,
        "trust_points": 100
      }
    ],
    "expected_components": [
      {
        "component_id": 55,
        "part_number": "AR9331",
        "name": "SoC Wi-Fi Qualcomm Atheros AR9331",
        "manufacturer": "Qualcomm Atheros",
        "category": "układ scalony",
        "quantity": 1,
        "trust_points": 100
      }
    ]
  },
  "detections": []
}
```

---

### Kody błędów `POST /api/identification/identify`

| HTTP | `error` | Nagłówki dodatkowe | Kiedy występuje |
|---|---|---|---|
| `413` | `image_too_large` | — | Plik przekracza `max_image_mb` (odrzucane strumieniowo podczas odczytu). |
| `415` | `unsupported_image` | — | Format inny niż JPEG / PNG / WEBP lub uszkodzony plik obrazu. |
| `422` | `validation_error` | — | Pusty plik, brak pola `file` lub `scan_type` spoza `{"pcb", "device"}`. |
| `429` | `rate_limited` | `Retry-After: <sekundy>` | Przekroczono limit zapytań per IP w oknie 60 s (`IDENTIFICATION_RATE_LIMIT_PER_MINUTE`). |
| `502` | `ai_upstream_error` | — | Błąd HTTP dostawcy VLM, niedostępna Ollama (bez fallbacku) lub niepoprawny JSON po 2 próbach. |
| `503` | `ai_disabled` | — | Moduł AI wyłączony na serwerze (`IDENTIFICATION_ENABLED=false`). |
| `503` | `ai_busy` | `Retry-After: <sekundy>` | Wszystkie sloty modelu zajęte dłużej niż `VLM_QUEUE_TIMEOUT_SECONDS`. |
| `504` | `ai_timeout` | — | Przekroczono limit czasu oczekiwania na odpowiedź modelu (`VLM_TIMEOUT_SECONDS`). |

---

## Wytyczne dla aplikacji mobilnej (React Native)

- Timeout klienta HTTP dla `POST /identify` ustawić na co najmniej **75 s** (domyślny `VLM_TIMEOUT_SECONDS=60` + przetworzenie obrazu).
- Po stronie telefonu przed wysłaniem warto wstępnie zmniejszyć zdjęcie (np. max `1600 px`), co przyspiesza upload w sieci komórkowej (backend i tak zweryfikuje i przeskaluje w RAM do `1280 px`).
- Przy `503 ai_busy` odczytać nagłówek `Retry-After` i pokazać użytkownikowi komunikat o kolejce z przyciskiem ponowienia.
- Przy `413` / `415` wyświetlić bezpośrednio pole `message` (gotowe komunikaty po polsku).
- Linki `doc_url` oraz `smd_lookup_url` otwierać w przeglądarce / podglądzie in-app bez pobierania i parsowania PDF-ów po stronie aplikacji (zgodnie z `PLAN.md`).
