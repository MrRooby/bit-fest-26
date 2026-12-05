# Ewaluacja lokalna VLM (Etap 2) i propozycje modeli NVIDIA NIM

Data: 2026-12-05  
Środowisko lokalne: NVIDIA GeForce RTX 2060 SUPER (8192 MiB VRAM), Ollama + `qwen3-vl:4b-instruct` (`Q4_K_M`, ~3.3 GB na dysku, `3571.9 MB` VRAM wg `/api/ps`).

---

## 1. Zestaw testowy (12 zdjęć z Wikimedia Commons)

Pobrane skryptem `backend/tmp/fetch_eval_images.py` do katalogu ignorowanego przez git (`backend/tmp/eval_images/`):
- **`pcb` (6 zdjęć):** `arduino_uno.jpg`, `raspberry_pi.jpg`, `psu_pcb.jpg`, `motherboard_ic.jpg` (strona lutowania — test negatywny), `amplifier_pcb.jpg`, `esp32_board.jpg`.
- **`device` (6 zdjęć):** `router_tplink.png`, `multimeter.jpg` (Fluke 87), `atx_psu.jpg` (etykieta 400W), `audio_amp.jpg` (Technics SU-3000), `hdd_label.jpg` (Seagate BarraCuda), `oscilloscope.jpg` (RIGOL DS1054Z).

---

## 2. Kontekst Ollamy (`OLLAMA_CONTEXT_LENGTH`)

Bez ustawionej zmiennej `OLLAMA_CONTEXT_LENGTH` w `/etc/systemd/system/ollama.service` zapytanie do `GET http://localhost:11434/api/ps` wykazało:
- **`context_length`: `4096`** (mimo że architektura modelu obsługuje `262144`),
- **`size_vram`: `3571890257` B** (~3.33 GiB na karcie 8 GiB).

Przy większych zdjęciach (`1280 px`), dłuższym prompcie systemowym i odpowiedziach z 6–8 detekcjami domyślne `4096` tokenów jest blisko granicy (w wariancie `v3` dwie odpowiedzi `pcb` zostały ucięte przy limicie wyjścia/kontekstu).  
**Zalecenie:** dla lokalnego serwera Ollamy (i profilu `ai-local` w Docker Compose w Etapie 5) ustawić **`OLLAMA_CONTEXT_LENGTH=8192`**, co bezpiecznie mieści się w 8 GB VRAM na RTX 2060 SUPER.

---

## 3. Wyniki porównawcze `prompts.py` (`v2` → `v3` → `v4`)

| Zbiór / Wersja | Poprawny JSON | Zdjęcia z `detections > 0` | Detekcje łącznie (`bbox` / `part` / `ocr`) | Czas min / mediana / max |
|---|---|---|---|---|
| `pcb` `v2` (baseline) | 6/6 | 5/6 | 28 (`28` / `10` / `19`) | 2,3 s / 12,2 s / 35,1 s |
| `pcb` `v3` (pośrednia) | 4/6 (2 ucięte JSON) | — | — | — |
| `pcb` `v4` (finalna) | **6/6** | 5/6 | 30 (`30` / `7` / `12`) | 2,1 s / 13,0 s / **14,9 s** |
| `device` `v2` (baseline) | 6/6 | 1/6 | 5 (`0` / `0` / `0`) | 2,2 s / 2,4 s / 10,2 s |
| `device` `v4` (finalna) | **6/6** | **4/6** | 24 (`0` / `0` / `0`) | 2,2 s / 10,2 s / **11,3 s** |

### Co poprawiły zmiany w `prompts.py` (`v4`)
1. **Tryb `device` przestał zwracać puste listy:** w `v2` model zwracał `detections: []` dla 5/6 obudowanych urządzeń z powodu kolizji z ogólną regułą o niewidocznych elementach. W `v4` dla zasilacza ATX, dysku HDD, multimetru Fluke 87 i oscyloskopu RIGOL DS1054Z generuje 6 typowych podzespołów wewnętrznych z `bbox: null`, `part_number: null`, `manufacturer: null` i `confidence` `0.55–0.68`.
2. **Eliminacja fałszywych `ocr_marking` z sitodruku PCB:** w `v2` model wpisywał do `ocr_marking` oznaczenia montażowe i napięcia z laminatu (`110V`, `100V`, `R1`, `D1`, `HDMI`, `USB2`), co uruchamiało błędne linki `smdcode.net`. W `v4` na `psu_pcb.jpg` `ocr_marking` dla elementów bez czytelnego nadruku spadło do `null`.
3. **Eliminacja kopiowania przykładów i ucinania JSON:** w `v3` podanie konkretnych nazw układów w treści reguł (`LM7805`, `ATMEGA328P`) oraz twardego limitu „max 8” spowodowało halucynowanie `LM7805` na płytkach, gdzie go nie ma, oraz ucięcie JSON-a przy próbie dobicia do 8 detekcji (`amplifier_pcb`, `arduino_uno`). W `v4` usunięto konkretne oznaczenia z reguł i zmieniono schemat na zwarty — maksymalny czas `pcb` spadł z **35,1 s** do **14,9 s**, a parsowanie wyniosło **12/12**.

### Zidentyfikowane ograniczenia modelu 4B (do porównania z większym VLM)
- Przy nieczytelnych układach na gęstych płytkach (`arduino_uno.jpg`) model 4B nadal potrafi zgadywać z pamięci ogólnej (`TPS7A4700` zamiast rzeczywistego stabilizatora na Arduino Uno, `"104"` na kondensatorach).
- Sporadycznie wstawia dosłowny łańcuch `"null"` zamiast JSON `null` (`esp32_board.jpg`) lub opisuje w języku polskim drobne kalki (`"Oszczepnik cyfrowy"` zamiast `"Oscyloskop cyfrowy"` na `oscilloscope.jpg`, `"Sony"` zamiast `"Technics"` na `audio_amp.jpg`).
- Na zdjęciach bardzo jednolitych bez zbliżenia (np. `router_tplink.png`, `audio_amp.jpg`) potrafi jeszcze zwrócić `detections: []`.

---

## 4. Propozycje modeli NVIDIA NIM (`https://integrate.api.nvidia.com/v1`)

Zweryfikowano na bieżącej liście dostępnych modeli z `GET https://integrate.api.nvidia.com/v1/models` (31 modeli):

### Modele VLM (do porównania z lokalnym `qwen3-vl:4b-instruct`)
1. **`nvidia/nemotron-3.5-super-vl-120b-a12b`** *(główny kandydat do ewaluacji VLM)*  
   Architektura MoE (120B łącznie / 12B parametrów aktywnych) — wyraźnie wyższa dokładność OCR małych nadruków SMD/IC i mniej halucynacji niż lokalny model 4B przy zachowaniu wysokiej szybkości odpowiedzi.
2. **`google/gemma-3-12b-it`** *(alternatywa VLM + ewentualnie wspólny model do rozmów)*  
   Natywny model multimodalny (obraz + tekst), bardzo dobry w języku polskim i trzymaniu formatu JSON. Lżejszy wariant `google/gemma-3-4b-it` nadaje się do testów porównawczych w podobnej klasie rozmiaru co lokalny Qwen 4B.
3. **`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`** *(opcjonalnie, z zastrzeżeniem)*  
   Bardzo szybki multimodalny MoE (3B aktywnych), ale jest to wariant *reasoning* — podobnie jak przy `qwen3-vl:4b` wymaga pilnowania `VLM_MAX_TOKENS`, żeby tokeny rozumowania nie wyczerpały limitu przed zwróceniem JSON.

### Modele LLM do rozmów (tekstowy asystent AI)
1. **`nvidia/nemotron-3.5-lightning-30b-a3b`** — lekki i bardzo szybki MoE do codziennych rozmów z użytkownikiem (dobór zamienników, podpowiedzi napraw i craftingu).
2. **`google/gemma-3-12b-it`** — bardzo dobra polszczyzna i instrukcje krok po kroku; dodatkową zaletą jest możliwość wykorzystania **jednego** ID modelu zarówno do czatu, jak i do analizy zdjęć.
3. **`nvidia/nemotron-3-ultra-550b-a55b`** lub **`mistralai/mistral-large-4-1t-a52b`** — cięższe modele do trudniejszych pytań diagnostycznych (analiza schematów zasilania, dobór równoważnych tranzystorów/regulatorów).

### Jak uruchomić porównanie z NVIDIA NIM po dodaniu klucza `nvapi-...`
1. Sprawdzenie modeli aktywnych dla konkretnego klucza:
   ```bash
   curl -sS https://integrate.api.nvidia.com/v1/models \
     -H "Authorization: Bearer $NVIDIA_API_KEY" | python3 -m json.tool
   ```
2. Uruchomienie `eval_vlm.py` bez zmiany kodu na tych samych 12 zdjęciach:
   ```bash
   cd backend
   uv run python scripts/eval_vlm.py tmp/eval_images/pcb --scan-type pcb \
     --base-url https://integrate.api.nvidia.com/v1 \
     --api-key "$NVIDIA_API_KEY" \
     --model nvidia/nemotron-3.5-super-vl-120b-a12b \
     --out tmp/eval_results/pcb_nim_nemotron.json

   uv run python scripts/eval_vlm.py tmp/eval_images/device --scan-type device \
     --base-url https://integrate.api.nvidia.com/v1 \
     --api-key "$NVIDIA_API_KEY" \
     --model nvidia/nemotron-3.5-super-vl-120b-a12b \
     --out tmp/eval_results/device_nim_nemotron.json
   ```
