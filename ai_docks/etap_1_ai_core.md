# Etap 1 — Rdzeń AI i ewaluacja lokalna (`qwen3-vl:4b-instruct`)

Powrót do indeksu: [Plan wdrożenia](./plan_wdrozenia.md)

---

## 1. Cel etapu

Zbudowanie całkowicie niezależnego, dobrze przetestowanego rdzenia AI modułu identyfikacji, który:
- działa lokalnie na **Ollama + `qwen3-vl:4b-instruct`** (wariant bez trybu *thinking*, szybki i bez wyczerpywania tokenów na rozumowanie) w budżecie **8 GB VRAM**;
- komunikuje się przez standard **OpenAI-compatible `/v1/chat/completions`**, dzięki czemu ten sam kod obsługuje później Colab (`vLLM`/`Ollama` + `cloudflared`) i chmurowe API (Gemini Flash / OpenRouter);
- **nie zależy jeszcze od MariaDB ani głównego szkieletu FastAPI**, więc można go wdrożyć i przetestować od razu na branchu `kamil_ai`.

---

## 2. Konfiguracja lokalnego środowiska (`qwen3-vl:4b-instruct`)

### Instalacja modelu w Ollama
```bash
ollama pull qwen3-vl:4b-instruct
ollama list
```

> **Uwaga techniczna:** Tag `qwen3-vl:4b` bez przyrostka `-instruct` uruchamia w Ollamie wariant *thinking*, który przez `/v1/chat/completions` zużywa limit `max_tokens` na pole `reasoning` i zwraca puste `content`. Do szybkiej ekstrakcji JSON w 8 GB VRAM używamy wariantu `qwen3-vl:4b-instruct`.

### Parametry zalecane pod 8 GB VRAM
Model `qwen3-vl:4b-instruct` zajmuje ~3,3 GB wag, co zostawia bezpieczny bufor VRAM na kontekst wizyjny i narzut CUDA. Aby uniknąć wyjścia poza 8 GB VRAM (OOM lub powolnego zrzucania na RAM):
- **Maksymalna rozdzielczość wejściowa:** dłuższy bok obrazu przeskalowany do `1280 px` (w razie potrzeby można zbić do `1024 px` w `.env`).
- **Limit równoległości:** `VLM_MAX_CONCURRENCY=1` (kolejne żądania czekają w kolejce zamiast ubijać kartę).
- **Okno kontekstu i determinizm:** w wywołaniach lokalnych `num_ctx=4096` (lub ograniczenie długości promptu/odpowiedzi przez `max_tokens=1500`) oraz `temperature=0.1` dla stabilnego JSON-a.

### Przykładowa konfiguracja `.env` dla Etapu 1
```env
IDENTIFICATION_ENABLED=true
VLM_PROVIDER=openai_compatible
VLM_BASE_URL=http://localhost:11434/v1
VLM_API_KEY=ollama
VLM_MODEL=qwen3-vl:4b-instruct
VLM_TIMEOUT_SECONDS=60
VLM_MAX_CONCURRENCY=1
IDENTIFICATION_MAX_IMAGE_MB=10
IDENTIFICATION_MAX_IMAGE_PX=1280
```

---

## 3. Zakres plików do utworzenia w Etapie 1

Docelowa lokalizacja w repozytorium: `backend/app/modules/identification/`.

### 3.1. `config.py`
Klasa ustawień oparta o `pydantic-settings` (`BaseSettings`), wczytująca zmienne środowiskowe z prefiksem lub jawnie:
- `identification_enabled: bool = True`
- `vlm_base_url: str` (np. `http://localhost:11434/v1`)
- `vlm_api_key: str = "ollama"`
- `vlm_model: str = "qwen3-vl:4b-instruct"`
- `vlm_timeout_seconds: float = 60.0`
- `vlm_max_concurrency: int = 1`
- `max_image_size_mb: int = 10`
- `max_image_dimension_px: int = 1280`
- `scan_retention_days: int = 30`
- `tmp_dir: Path`

### 3.2. `schemas.py`
Ścisłe kontrakty Pydantic v2 dla wyjścia VLM oraz warstw wewnętrznych:
- `ScanType = Literal["pcb", "device"]`
- `BBox`: znormalizowane współrzędne `x`, `y`, `w`, `h` w zakresie `0.0..1.0` (`Field(ge=0.0, le=1.0)`), opcjonalne na poziomie detekcji (`bbox: BBox | None = None`).
- `VLMDetectionItem`:
  - `component_type: str` (np. `mikrokontroler`, `regulator_napiecia`, `kondensator`, `złącze`, `tranzystor`)
  - `name: str` (czytelna nazwa komponentu)
  - `manufacturer: str | None = None`
  - `mpn: str | None = None` (numer katalogowy tylko gdy czytelny lub jednoznaczny; `None` zamiast zgadywania)
  - `package_type: str | None = None` (np. `SOIC-8`, `QFP-48`, `TO-220`)
  - `ocr_marking: str | None = None` (surowy odczyt napisów z obudowy)
  - `function_description: str` (krótki opis roli w układzie po polsku)
  - `reusability_note: str | None = None` (czy warto wylutować / do czego się przyda)
  - `confidence: float = Field(ge=0.0, le=1.0)`
  - `bbox: BBox | None = None`
- `VLMScanResult`:
  - `summary: str` (krótki opis płytki lub urządzenia)
  - `detected_device_name: str | None = None` (głównie dla `scan_type="device"`, opcjonalnie dla `pcb`)
  - `detections: list[VLMDetectionItem]`

### 3.3. `image_utils.py`
Moduł przygotowania obrazu i ochrony prywatności (biblioteka `Pillow`):
1. **Walidacja rozmiaru i formatu:** odrzucenie pustych plików, plików powyżej `max_image_size_mb` oraz nieobsługiwanych typów (akceptujemy JPEG, PNG, WEBP — sprawdzane po nagłówku obrazu przez `Image.open` + `verify()`, nie tylko po rozszerzeniu).
2. **Korekta orientacji i usunięcie EXIF:** `ImageOps.exif_transpose(img)` przed konwersją, następnie zapis do czystego bufora JPEG bez metadanych EXIF (usuwa współrzędne GPS i dane telefonu).
3. **Skalowanie pod VLM:** zmniejszenie proporcjonalne tak, aby dłuższy bok nie przekraczał `max_image_dimension_px` (domyślnie `1280 px`), konwersja do `RGB` i kompresja JPEG (`quality=85`).
4. **Bezpieczne pliki tymczasowe:** kontekstowy manager lub helper zapisujący przetworzony obraz pod losową nazwą UUID w katalogu `tmp` i **zawsze** usuwający plik w bloku `finally:`.

### 3.4. `ai/base.py`
Prosty protokół (`typing.Protocol`):
```python
class IdentificationProvider(Protocol):
    async def analyze_image(self, image_path: Path, scan_type: ScanType) -> VLMScanResult: ...
```
Pozwala bez ingerencji w resztę kodu podpiąć w przyszłości inny provider (np. dwuetapowy YOLO + VLM lub dedykowane SDK).

### 3.5. `ai/prompts.py`
Osobne, wersjonowane prompty dla obu trybów:
- **`pcb`:** identyfikacja głównych i wartościowych komponentów na płytce (IC, regulatory, tranzystory mocy, dławiki, złącza, przekaźniki, sensory), dokładny odczyt napisów na obudowach (`ocr_marking`), zakaz zmyślania nieczytelnych MPN (jeśli napis jest rozmazany — `mpn: null`, niższe `confidence`), znormalizowany `bbox` (`0..1`) dla wykrytych elementów.
- **`device`:** identyfikacja marki/modelu całego urządzenia (lub typu sprzętu, jeśli brak tabliczki znamionowej), podsumowanie co w środku może być wartościowe do odzysku (`detections` jako lista spodziewanych lub widocznych modułów/komponentów z oznaczeniem niepewności).
- **Wymuszenie formatu:** jasna instrukcja zwrócenia wyłącznie poprawnego JSON zgodnego ze schematem `VLMScanResult`, bez dodatkowych opisów i bez generowania linków URL przez model (linki generuje wyłącznie `datasheet.py`).

### 3.6. `ai/vlm_provider.py`
Adapter komunikacji przez `httpx.AsyncClient`:
- Enkoduje przygotowany obraz JPEG do `data:image/jpeg;base64,...`.
- Wysyła żądanie `POST {VLM_BASE_URL}/chat/completions` z nagłówkiem `Authorization: Bearer {VLM_API_KEY}`.
- Stosuje `response_format: {"type": "json_object"}` (z bezpiecznym fallbackiem dla serwerów, które odrzucają ten parametr lub zwracają JSON owinięty w blok ```` ```json ... ``` ````).
- Waliduje odpowiedź przez `VLMScanResult.model_validate_json(...)`.
- W przypadku błędu walidacji JSON wykonuje maksymalnie 1 lekkie czyszczenie odpowiedzi; błędy sieci, timeouty lub niepoprawną strukturę mapuje na czytelny wyjątek domenowy `VLMProviderError` (który w Etapie 2 ustawia status skanu na `failed`).

### 3.7. `ai/datasheet.py`
Czysta, deterministyczna logika linków dokumentacji (zgodna z `PLAN.md`):
- Dla niepustego, zwalidowanego `mpn` (oczyszczonego z białych znaków i niebezpiecznych znaków, zakodowanego przez `urllib.parse.quote_plus`):
  - link zapasowy AllDatasheet: `https://www.alldatasheet.com/view.jsp?Searchword={mpn_encoded}` (otwierany wyłącznie po stronie użytkownika w przeglądarce/aplikacji — bez żadnego scrapingu i pobierania PDF-ów po stronie backendu).
- Dla krótkich oznaczeń SMD (`ocr_marking` o długości 2–4 znaków alfanumerycznych, gdy `mpn` jest puste):
  - opcjonalny link pomocniczy do wyszukania kodu SMD: `https://www.smdcode.net/en/smd-code/{code_encoded}` (lub pole `smd_lookup_url`).
- **Zasada bezpieczeństwa:** funkcja nigdy nie zwraca URL-i wygenerowanych przez VLM (eliminacja halucynacji i phishingu).

---

## 4. Plan testów i danych testowych

### 4.1. Testy automatyczne (`pytest`)
- `tests/identification/test_image_utils.py`: poprawna walidacja JPEG/PNG, odrzucenie pliku tekstowego udającego JPG, odrzucenie pliku ponad limit MB, potwierdzenie usunięcia metadanych EXIF, przeskalowanie obrazu `4000x3000` do max `1280 px`, gwarantowane usunięcie pliku tymczasowego nawet przy rzuceniu wyjątku.
- `tests/identification/test_datasheet.py`: generowanie linku AllDatasheet, enkodowanie znaków specjalnych, brak linku przy pustym MPN, obsługa krótkich kodów SMD.
- `tests/identification/test_vlm_provider.py`: testy z `httpx.MockTransport` — poprawny JSON, JSON w bloku markdown, błędny JSON, timeout VLM, błąd `500` z serwera VLM.

### 4.2. Skrypt CLI do ewaluacji lokalnej
Prosty skrypt uruchomieniowy (np. `backend/scripts/eval_vlm.py`):
- przyjmuje ścieżkę do zdjęcia (lub katalogu zdjęć) oraz `--scan-type pcb|device`;
- przepuszcza obraz przez `image_utils` + `vlm_provider` + `datasheet`;
- wypisuje w terminalu sformatowany JSON, czas inferencji (ms) oraz zużycie/błędy — pozwala w kilka minut porównać `qwen3-vl:4b-instruct` (lokalnie), `Qwen3-VL-32B` (Colab) i `Gemini Flash` na tym samym zestawie zdjęć.

### 4.3. Dane testowe do ewaluacji promptów
1. **Własny „złoty zbiór” (15–20 zdjęć z telefonu):** zdjęcia w realnych warunkach (różne światło, kąt, odbicia flesza) — np. zasilacz ATX, stara płyta główna, router, moduł ładowarki/Arduino, kilka całych urządzeń do trybu `device` — z prostym plikiem `ground_truth.json` (lista prawdziwych MPN i typów elementów).
2. **Publiczne zbiory PCB i elektrośmieci:**
   - **FPIC / FICS-PCB** (wysokiej rozdzielczości płytki z adnotacjami komponentów i oznaczeń tekstowych — dobre do weryfikacji OCR).
   - **PCB-Vision (`hifexplo/PCBVision` na Hugging Face)** — zdjęcia pod recykling elektrośmieci (IC, kondensatory, złącza).
   - **PCB Component Detection Consolidated Dataset (Kaggle)** — ujednolicony zbiór z etykietami komponentów.
   - **E-Waste Image Dataset (Kaggle)** — zdjęcia całych urządzeń do testów trybu `scan_type=device`.

---

## 5. Kryteria ukończenia Etapu 1 (Definition of Done)

- [ ] `ollama run qwen3-vl:4b-instruct` działa lokalnie na 8 GB VRAM i zwraca poprawny JSON dla testowych zdjęć PCB oraz urządzeń.
- [ ] Wszystkie pliki warstwy `ai/`, `config.py`, `schemas.py`, `image_utils.py` nie mają żadnej zależności od MariaDB ani FastAPI routerów.
- [ ] Wszystkie testy jednostkowe `pytest` dla Etapu 1 przechodzą na mockach (bez konieczności dostępu do internetu lub GPU na CI).
- [ ] Przetestowano skryptem CLI co najmniej 10 własnych zdjęć (`pcb` i `device`) i dopracowano prompty pod `qwen3-vl:4b-instruct`.
