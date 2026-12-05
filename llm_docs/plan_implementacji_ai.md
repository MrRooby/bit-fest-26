# Plan implementacji: połączenie backendu z modelem AI (asystent identyfikacji)

Zakres wynika z `PLAN.md`: **asystent AI jest opcjonalny**, pomaga zidentyfikować urządzenie i wartościowe komponenty, model wizyjny (VLM) jest wywoływany **tylko przez backend**, a aplikacja ma działać bez niego. Ten plan nie dodaje innych funkcji AI (czat, wycena, automatyczne ogłoszenia).

Źródła: `PLAN.md` i `DB.md` z `master` (schemat bazy, zmergowany z `FARTEK-DB`), `ai_docks/*` (wcześniejszy plan modułu), kod w `backend/` na `kamil_ai`.

---

## 1. Stan obecny

**Gotowe (`backend/app/modules/identification/`, niezacommitowane, 16 testów przechodzi):**

| Plik | Co robi |
|---|---|
| `config.py` | ustawienia z `.env` (`VLM_BASE_URL`, `VLM_MODEL`, limity) |
| `schemas.py` | kontrakt JSON z VLM: `VLMScanResult`, `VLMDetectionItem`, `BBox` |
| `image_utils.py` | walidacja obrazu, usunięcie EXIF, skalowanie do 1280 px, JPEG |
| `ai/prompts.py` | prompty `pcb` i `device` (PL, zakaz zmyślania MPN i URL-i) |
| `ai/vlm_provider.py` | klient OpenAI-compatible `/chat/completions` (Ollama, vLLM, OpenRouter, Gemini), fallback bez `response_format`, czyszczenie `<think>` i bloków markdown |
| `ai/datasheet.py` | deterministyczne linki AllDatasheet i smdcode.net |
| `scripts/eval_vlm.py` | CLI do porównywania modeli na zdjęciach |

**Brakuje:** aplikacji FastAPI (`main.py`, `fastapi` w zależnościach), routera, dostępu do MariaDB.

## 2. Rozbieżności `ai_docks/*` z planem zespołu

Wcześniejszy plan (`ai_docks/`) powstał przed `DB.md` i w kilku miejscach mu przeczy:

| `ai_docks/*` zakłada | `PLAN.md` / `DB.md` mówi | Wniosek |
|---|---|---|
| Alembic i migracje | jeden `db/schema.sql`, **bez migracji** | migracje odpadają |
| 2 tabele `identification_scans` / `_detections` + retencja 30 dni | „Asystent AI: **na razie bez tabel**” | moduł bezstanowy (sekcja 3) |
| moduł sam tworzy rekordy w `components` (`/confirm`) | komponenty dodają użytkownicy; za dodanie są `point_events`, weryfikacja przez `content_votes` | moduł AI **nie zapisuje** do bazy, aplikacja używa zwykłego endpointu dodawania komponentu |
| pola `mpn`, `datasheet_url` | `components.part_number`, `manufacturer_doc_url` (priorytet), `alldatasheet_url` | ujednolicić nazewnictwo |
| `detected_device_name` jako jeden tekst | `devices(manufacturer, model)` + `device_trade_names` | model zwraca producenta i model osobno |
| `BackgroundTasks` + polling statusu | brak tabel, więc nie ma gdzie trzymać statusu | jedno synchroniczne żądanie |
| `identification_enabled = True` w kodzie | AI opcjonalne, community serwer ma się stawiać prosto | domyślnie `false` |

## 3. Rekomendowana architektura: jeden bezstanowy endpoint

```mermaid
sequenceDiagram
    participant RN as Aplikacja (RN + SQLite)
    participant API as FastAPI /api/identification
    participant VLM as VLM (Ollama / chmura)
    participant DB as MariaDB (tylko odczyt)

    RN->>API: POST /identify (zdjęcie, scan_type)
    API->>API: walidacja, strip EXIF, resize (w pamięci)
    API->>VLM: /chat/completions (obraz + prompt)
    VLM-->>API: JSON (summary, device, detections)
    API->>DB: szukaj part_number w components, urządzenia w devices
    API-->>RN: wynik + dopasowane id + linki do dokumentacji
    RN->>RN: zapis zdjęcia i wyniku w SQLite (historia offline)
    Note over RN: dalej zwykłe API zespołu:<br/>dodaj komponent / dodaj do zapasu
```

**Dlaczego tak:**
- zero nowych tabel, zgodnie z `DB.md`; nie trzeba migracji, retencji ani sprzątania;
- zdjęcie nigdy nie trafia na dysk serwera (przetwarzanie w pamięci), więc nie ma problemu z prywatnością;
- *human-in-the-loop* mamy za darmo: użytkownik zatwierdza wynik zwykłym formularzem „dodaj komponent”, wypełnionym danymi z AI, i dostaje za to punkty jak za każdy inny wkład; nowy komponent startuje jako niezweryfikowany;
- moduł wyłączony albo VLM niedostępny nie dotyka niczego poza tym jednym endpointem.

**Koszt:** żądanie trwa 3–60 s (zależnie od modelu), więc telefon musi trzymać połączenie z długim timeoutem. Gdy model jest zajęty dłużej niż `VLM_QUEUE_TIMEOUT_SECONDS`, backend zwraca `503` z `Retry-After`.

Wariant asynchroniczny (kolejka + tabele + polling) warto rozważyć dopiero, gdy pomiary pokażą inferencję powyżej ~60 s albo zespół zechce trzymać historię skanów na serwerze.

## 4. Kontrakt API

### `GET /api/identification/status`
```json
{ "enabled": true, "scan_types": ["pcb", "device"], "max_image_mb": 10 }
```
Aplikacja wywołuje go przy wejściu na ekran. `enabled: false` albo brak sieci: przycisk „Nowy skan” wyłączony, historia z SQLite nadal dostępna.

### `POST /api/identification/identify`
`multipart/form-data`: `file` (JPEG/PNG/WEBP), `scan_type` (`pcb` | `device`).

```json
{
  "scan_type": "pcb",
  "model": "qwen3-vl:4b",
  "prompt_version": "v2",
  "summary": "Płytka zasilacza impulsowego z regulatorem 3.3 V.",
  "device": { "manufacturer": null, "model": null, "matched_device_id": null, "known_components": [] },
  "detections": [
    {
      "category": "regulator napięcia",
      "name": "Regulator napięcia 3.3 V",
      "manufacturer": "AMS",
      "part_number": "AMS1117-3.3",
      "package_type": "SOT-223",
      "ocr_marking": "AMS1117 3.3",
      "function_description": "Zasila logikę płytki napięciem 3.3 V.",
      "reusability_note": "Popularny, przydatny w projektach 3.3 V.",
      "confidence": 0.91,
      "bbox": { "x": 0.42, "y": 0.31, "w": 0.14, "h": 0.11 },
      "matched_component_id": 17,
      "doc_url": "https://producent.example/ams1117.pdf",
      "doc_source": "manufacturer",
      "smd_lookup_url": null
    }
  ]
}
```

- `doc_source`: `manufacturer` (z `components.manufacturer_doc_url`), `alldatasheet` (z `components.alldatasheet_url`), `alldatasheet_search` (link wygenerowany przez `datasheet.py`) albo `null`. URL-e nigdy nie pochodzą od modelu.
- Ramka `bbox` jest znormalizowana do `0..1` i może mieć wartość `null`.

**Błędy** (body: `{"error": "<kod>", "message": "<komunikat PL>"}`):

| HTTP | `error` | Kiedy |
|---|---|---|
| 413 | `image_too_large` | plik ponad limit |
| 415 | `unsupported_image` | nie obraz / zły format |
| 422 | `validation_error` | zły `scan_type` |
| 503 | `ai_disabled` | `IDENTIFICATION_ENABLED=false` |
| 503 | `ai_busy` | model zajęty dłużej niż limit kolejki (+ `Retry-After`) |
| 502 | `ai_upstream_error` | błąd HTTP z VLM albo JSON niezgodny ze schematem po ponowieniu |
| 504 | `ai_timeout` | przekroczony `VLM_TIMEOUT_SECONDS` |

### Co aplikacja robi z wynikiem (bez nowych endpointów AI)
- `matched_component_id` ustawione: karta komponentu, akcja „dodaj do zapasu” przez zwykłe API zapasu (`inventory_items`).
- `matched_component_id = null`: formularz „dodaj komponent” wypełniony danymi z detekcji, wysłany zwykłym endpointem komponentów.
- `device.matched_device_id`: analogicznie dla urządzeń.

## 5. Zmiany w warstwie AI (istniejący kod)

1. **Provider przyjmuje bajty, nie ścieżkę:** `analyze_image(image_bytes: bytes, scan_type)`. `temporary_prepared_image` i `cleanup_tmp_dir` przestają być potrzebne (usunąć razem z `IDENTIFICATION_TMP_DIR`).
2. **Współdzielony `httpx.AsyncClient`** tworzony w `lifespan` FastAPI zamiast nowego klienta na każde żądanie.
3. **Semafor z limitem czasu oczekiwania:** `asyncio.wait_for(semaphore.acquire(), VLM_QUEUE_TIMEOUT_SECONDS)`, a po przekroczeniu `ai_busy`. Provider musi być singletonem (jeden semafor na proces).
4. **Jedno ponowienie przy niepoprawnym JSON:** było w planie Etapu 1, w kodzie go nie ma.
5. **Współrzędne `bbox` w Qwen3-VL:** rodzina Qwen3-VL natywnie zwraca współrzędne w skali 0–1000, a obecny walidator odrzuca wartości powyżej 1.05, więc ramki będą po cichu znikać. Do sprawdzenia skryptem `eval_vlm.py`; potem albo prosimy w prompcie o skalę 0–1000 i dzielimy przez 1000, albo wykrywamy skalę w walidatorze.
6. **Nazewnictwo zgodne z bazą:** `mpn` → `part_number`, `component_type` → `category` (wartości jak w `components.category`, lista do ustalenia z zespołem), `detected_device_name` → `device_manufacturer` + `device_model`. Podbić `PROMPT_VERSION` do `v2`.
7. **Kontekst Ollamy:** przez endpoint OpenAI-compatible nie da się przekazać `num_ctx`. Ustawić `OLLAMA_CONTEXT_LENGTH` (albo Modelfile) i sprawdzić, czy obraz 1280 px + prompt + 1500 tokenów odpowiedzi mieszczą się w kontekście. Obcięcie kontekstu objawia się urwanym JSON-em.
8. **Opcjonalnie:** `response_format: {"type": "json_schema", ...}` wygenerowany z modelu Pydantic, z fallbackiem do `json_object`, a potem bez formatu. Mniej błędów parsowania na małym modelu, ale obsługa różni się między serwerami, więc do sprawdzenia na każdym.
9. **`identification_enabled` domyślnie `False`** w `config.py` i `.env.example`.

## 6. Dopasowanie do bazy (tylko odczyt)

Moduł definiuje mały interfejs, więc da się go testować i rozwijać, zanim baza będzie gotowa:

```python
class CatalogLookup(Protocol):
    async def find_component(self, part_number: str, manufacturer: str | None) -> ComponentMatch | None: ...
    async def find_device(self, manufacturer: str | None, model: str | None) -> DeviceMatch | None: ...
```

- **Komponenty:** `part_number = ?` (opcjonalnie zawężone po `manufacturer`), `deleted_at IS NULL`. Korzysta z indeksu `(part_number, manufacturer)`; domyślne porównanie w `utf8mb4` nie rozróżnia wielkości liter.
  - **Kilka trafień:** `part_number` nie jest unikalny (zwykły indeks), więc jedno oznaczenie może pasować do kilku rekordów, np. duplikatów od różnych użytkowników. Wybieramy jeden: `ORDER BY is_verified DESC, vote_count DESC LIMIT 1` (albo zwracamy kandydatów, patrz decyzja w sekcji 12).
  - **Różny zapis oznaczeń:** „AMS1117-3.3”, „AMS1117 3.3” i „AMS11173.3” to dla bazy różne wartości. Normalizacja po stronie Pythona pomaga tylko po stronie zapytania. Bez znormalizowanej kolumny w `components` (np. `part_number_norm` z indeksem) część trafień przepadnie. To zmiana w schemacie, więc decyduje osoba od bazy (sekcja 12).
- **Kategorie:** `components.category` to dowolny tekst. Model mapuje wynik na wspólną listę kategorii (sekcja 12), żeby formularz „dodaj komponent” nie tworzył wariantów typu „kondensator” / „Kondensator elektrolityczny”.
- **Dokumentacja:** `manufacturer_doc_url`, potem `alldatasheet_url`, potem link wygenerowany przez `datasheet.py`.
- **Urządzenia:** `(manufacturer, model)`, a gdy brak trafienia, `device_trade_names.trade_name`.
- **Znane komponenty urządzenia:** gdy w trybie `device` urządzenie zostanie dopasowane, backend dołącza do odpowiedzi komponenty z `device_components` (z ilością) jako pewne dane z bazy, obok przypuszczeń modelu. W odpowiedzi API: `device.known_components: [{component_id, part_number, name, quantity}]`. To realizuje opis asystenta z `PLAN.md` („urządzenie i wartościowe komponenty w nim”) na danych, które już są w bazie.
- Implementacja MariaDB korzysta z warstwy DB zespołu (sesja/połączenie). Moduł AI nie tworzy własnej.

## 7. Docelowa struktura

```text
backend/app/modules/identification/
├── config.py        # + VLM_QUEUE_TIMEOUT_SECONDS, enabled=False; bez TMP_DIR/RETENTION
├── schemas.py       # kontrakt VLM + schematy odpowiedzi API
├── image_utils.py   # tylko prepare_image_bytes (w pamięci)
├── catalog.py       # CatalogLookup + implementacja MariaDB + fake do testów
├── service.py       # identify(): obraz → VLM → dopasowanie → odpowiedź
├── router.py        # GET /status, POST /identify, mapowanie błędów na HTTP
└── ai/              # base.py, prompts.py, vlm_provider.py, datasheet.py
```

Rejestracja routera i providera w `lifespan` w głównym `main.py` (szkielet backendu należy do osoby od backendu).

## 8. Modele i dostawcy API

Stan na grudzień 2026. Darmowe oferty zmieniają się co kilka tygodni (limity, lista modeli, wycofania), a większość danych pochodzi z blogów agregatorów, które sobie przeczą. Przed użyciem każdą pozycję sprawdzić na stronie dostawcy. Pewniejsze informacje oznaczone są jako „oficjalnie”.

### 8.1. Wymagania, które decydują o wyborze

- **Wejście obrazu + dobry odczyt drobnych napisów** (oznaczenia na układach) i wiedza o elektronice (rozpoznanie funkcji, producenta).
- **Endpoint OpenAI-compatible** `/chat/completions`, wtedy zmiana dostawcy to tylko `.env` (kod już to obsługuje).
- **Zgodność z regulaminem w UE.** Aplikacja jest dla użytkowników w Polsce.
- **Self-hosting:** community serwer musi móc działać na lokalnym modelu albo bez AI.

### 8.2. Porównanie dostawców

| Dostawca | Koszt | Modele z obrazem | Ograniczenia | Do czego |
|---|---|---|---|---|
| **Ollama lokalnie** | 0 zł, własne GPU | `qwen3-vl:4b` / `:8b`, `qwen3.5:4b` / `:9b`, `gemma4:e4b` / `12b` | jakość i czas zależne od karty; 8 GB VRAM to modele do ~9B w Q4 | development, prywatność, community serwery z GPU |
| **NVIDIA NIM** (`build.nvidia.com`) | darmowy dostęp próbny po rejestracji w NVIDIA Developer Program | m.in. `nemotron-3.5-super-vl-120b-a12b` i `nemotron-3-nano-omni-30b-a3b` (oficjalnie na liście katalogu), Mistral Large 4, Gemma 4 | warunki próbne: **tylko testy i ewaluacja, nie produkcja**; limity nieopublikowane (społeczność podaje ~40 RPM); modele mają daty wycofania (potem HTTP 410) | ewaluacja dużych modeli, porównanie z lokalnym; demo po potwierdzeniu, że mieści się w „evaluation” |
| **OpenRouter `:free`** | 0 zł; po jednorazowym doładowaniu 10 USD wyższy limit | `nvidia/nemotron-3.5-super-vl:free`, `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free` | oficjalnie 20 RPM i **50 zapytań dziennie** (1000/dzień po zakupie 10 USD kredytów); lista darmowych modeli szybko się zmienia | zapasowy dostawca, demo z małym ruchem |
| **Gemini API** (AI Studio) | darmowy tier + płatny (Flash-Lite tani) | Gemini Flash / Flash-Lite, Gemma 4 | oficjalnie w regulaminie: **udostępniając aplikację użytkownikom w EOG wolno korzystać tylko z płatnych usług**; w darmowym tierze Google używa danych do ulepszania produktów | tylko płatnie (np. z kredytów Google Cloud), jeśli zespół wybierze chmurę |
| **Azure for Students** | ok. 100 USD kredytu rocznie dla studentów (do potwierdzenia) | modele z obrazem w Azure AI Foundry | weryfikacja studencka, inne API (deploymenty Azure), kredyt się kończy | opcja, jeśli ktoś z zespołu ma konto studenckie |

**Odrzucone:**
- **GitHub Models:** według jednego źródła wycofane 30.07.2026, a starsze źródła podają bardzo niskie limity.
- **Groq, Cerebras, Mistral:** brak potwierdzonego darmowego API z wejściem obrazu.
- **OpenAI:** studencki kredyt dotyczy Codex/ChatGPT, nie API.

Nie znalazłem żadnej darmowej oferty API przeznaczonej konkretnie dla studentów, która nadawałaby się tutaj. Darmowe są oferty ogólne (NVIDIA, OpenRouter) i obie mają ograniczenia opisane wyżej.

### 8.3. Uwaga o modelach do OCR

W rankingach OCR dokumentów (OmniDocBench) prowadzą małe, wyspecjalizowane modele (np. PaddleOCR-VL 0.9B), a Qwen3-VL jest daleko za nimi. To jednak testy na skanach dokumentów, nie na zdjęciach płytek. Wyspecjalizowany OCR nie rozpozna też funkcji układu. Na MVP zostaje jeden VLM. Dwuetapowy wariant (OCR + VLM) rozważamy tylko, jeśli ewaluacja (etap 2) pokaże, że odczyt oznaczeń jest główną słabością.

### 8.4. Rekomendacja

| Środowisko | Dostawca | Model startowy | Uzasadnienie |
|---|---|---|---|
| **Development** | Ollama | `qwen3-vl:8b` (albo `:4b`, gdy brakuje VRAM) | za darmo, bez limitów, zdjęcia nie wychodzą z komputera |
| **Ewaluacja** (etap 2) | Ollama + NVIDIA NIM | lokalne `qwen3-vl`, `qwen3.5`, `gemma4` vs `nemotron-3.5-super-vl` | to dokładnie „testy i ewaluacja” z warunków NVIDII; pokazuje, ile tracimy na małym modelu |
| **Demo na hackathonie** | najlepszy z ewaluacji: lokalnie albo NVIDIA NIM, OpenRouter `:free` jako zapas | zależnie od wyników | demo to niewielki ruch; warunki NVIDII trzeba potwierdzić przed użyciem |
| **Community serwer** | Ollama na własnym GPU albo płatne API (klucz właściciela serwera) | konfiguracja w `.env` | darmowe tiery nie są do produkcji; domyślnie AI wyłączone |

**Zalecana zmiana w kodzie:** lista zapasowych dostawców (`VLM_FALLBACK_*`). Gdy główny dostawca zwróci błąd 429/5xx albo przekroczy czas, backend próbuje następnego. Darmowe tiery często odpowiadają 429, więc ma to sens przy NVIDIA + OpenRouter. Decyzja w sekcji 12.

**Prywatność:** darmowe tiery chmurowe mogą przechowywać i analizować przesłane zdjęcia. EXIF jest już usuwany, ale zdjęcie całego urządzenia może pokazywać mieszkanie użytkownika. Aplikacja powinna o tym informować przed pierwszym skanem, gdy serwer używa API chmurowego. Do tego `GET /status` może zwracać pole `provider_type: "local" | "cloud"`.

## 9. Konfiguracja i self-hosting

| Zmienna | Domyślnie | Uwagi |
|---|---|---|
| `IDENTIFICATION_ENABLED` | `false` | bez AI serwer nie potrzebuje żadnej usługi VLM |
| `VLM_BASE_URL` / `VLM_API_KEY` / `VLM_MODEL` | Ollama, `qwen3-vl:4b` | zmiana dostawcy = zmiana tych 3 zmiennych |
| `VLM_TIMEOUT_SECONDS` | `60` | timeout pojedynczej inferencji |
| `VLM_MAX_CONCURRENCY` | `1` | `1` dla lokalnej karty 8 GB |
| `VLM_QUEUE_TIMEOUT_SECONDS` | `30` | ile żądanie czeka na wolny model przed `503` |
| `VLM_TEMPERATURE` / `VLM_MAX_TOKENS` | `0.1` / `1500` | |
| `IDENTIFICATION_MAX_IMAGE_MB` / `_PX` | `10` / `1280` | |

Docker Compose: usługa `ollama` w profilu `ai-local` (`docker compose --profile ai-local up`). Bez profilu stack startuje jak zwykle. Klucze do API chmurowych tylko w `.env`, nigdy w repo. Przykładowe konfiguracje dostawców z sekcji 8 (Ollama, NVIDIA NIM, OpenRouter) w `.env.example`. Adresy bazowe sprawdzić w dokumentacji dostawców, np. NVIDIA NIM: `https://integrate.api.nvidia.com/v1`, OpenRouter: `https://openrouter.ai/api/v1`.

## 10. Etapy

| # | Etap | Zależności | Gotowe, gdy |
|---|---|---|---|
| 1 | Dopracowanie rdzenia AI (pkt 5.1–5.6, 5.9) | brak, można od razu | testy na mockach przechodzą, provider przyjmuje bajty, ponawia przy złym JSON, normalizuje `bbox` |
| 2 | Ewaluacja promptów `eval_vlm.py` na 10–20 własnych zdjęciach (`pcb` i `device`); porównanie lokalnych `qwen3-vl` / `qwen3.5` / `gemma4` z `nemotron-3.5-super-vl` na NVIDIA NIM (sekcja 8.4) | etap 1, Ollama lokalnie, konto NVIDIA Developer | znany czas inferencji i jakość odczytu oznaczeń; decyzja, który model na demo |
| 3 | `service.py` + `router.py` + `catalog.py` z implementacją fake | szkielet FastAPI od zespołu (albo uzgodnienie, że dodajemy `fastapi` sami) | oba endpointy działają w `/docs`, testy API z mockiem VLM i fake katalogiem |
| 4 | `catalog.py` na MariaDB | `db/schema.sql` i warstwa DB zespołu | dopasowanie po `part_number` i `devices` działa na bazie testowej |
| 5 | Profil `ai-local` w Compose i opis w README | główny `docker-compose.yml` | stack startuje z AI i bez AI; zatrzymana Ollama daje `502/504` tylko na `/identify` |

Frontend (ekran skanu, historia w SQLite, wypełnianie formularza komponentu) to osobny zakres. Ten plan dostarcza mu kontrakt z sekcji 4.

## 11. Testy

- **Jednostkowe** (już są, do aktualizacji): obraz, linki, provider na `httpx.MockTransport`. Dojdą: ponowienie przy złym JSON, skala `bbox` 0–1000, `ai_busy` przy zajętym semaforze.
- **API:** `TestClient` z podmienionym providerem i `CatalogLookup`: wyłączony moduł daje `503`, za duży plik `413`, poprawny przepływ zwraca dopasowane `matched_component_id` i `doc_source=manufacturer`.
- Na CI nie ma żadnych wywołań prawdziwego modelu ani płatnych API.

## 12. Decyzje do podjęcia przez zespół

1. **Asystent AI a VLM** (otwarte pytanie w `PLAN.md`): ten plan zakłada, że asystent = jeden VLM za backendem. Potwierdzić.
2. **Bezstanowy endpoint zamiast tabel `identification_*`:** zgodne z `DB.md` („na razie bez tabel”), ale wymaga akceptacji. Wtedy `ai_docks/etap_2` i `etap_3` są nieaktualne.
3. **Lista wartości `components.category`**, na którą model ma mapować wynik (sekcja 6).
   - **Kilka komponentów z tym samym `part_number`:** zwracamy najlepiej ocenionego (zweryfikowany, najwięcej głosów) czy listę kandydatów do wyboru przez użytkownika?
   - **Znormalizowana kolumna oznaczenia** (`part_number_norm` z indeksem) w `components`: dodajemy do `db/schema.sql`? Decyduje osoba od bazy.
4. **Autoryzacja:** czy `/identify` wymaga zalogowania (ochrona przed nadużyciem przy płatnym API) i jaki jest mechanizm auth.
5. **Prefiks ścieżek** (`/api/identification/...` czy konwencja zespołu).
6. **Kto stawia szkielet FastAPI i warstwę DB**, z której korzysta `catalog.py`.
7. **Model na demo:** lokalny (darmowy, prywatny, słabszy) czy NVIDIA NIM / OpenRouter (mocniejszy, ale warunki próbne i dzienne limity). Decyzja po etapie 2 (sekcja 8.4).
8. **Warunki NVIDIA NIM:** czy pokaz na hackathonie mieści się w „testach i ewaluacji” z warunków próbnych. Przeczytać regulamin przy zakładaniu konta.
9. **Zapasowi dostawcy** (`VLM_FALLBACK_*`, sekcja 8.4): dodajemy czy zostajemy przy jednym dostawcy?
10. **Komunikat o prywatności** w aplikacji przy serwerze z API chmurowym (pole `provider_type` w `/status`): akceptujemy?
11. **Płatne API:** czy ktoś z zespołu ma kredyty (Azure for Students, Google Cloud), które można przeznaczyć na płatny tier, gdyby darmowe zawiodły?
