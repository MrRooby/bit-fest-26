# Ewaluacja VLM (Etap 2 i poprawki v5 na 30 zdjęciach)

Data: 2026-12-05  
Środowisko lokalne: NVIDIA GeForce RTX 2060 SUPER (8192 MiB VRAM), Ollama + `qwen3-vl:4b-instruct` (`Q4_K_M`, ~3.3 GB na dysku, `3571.9 MB` VRAM wg `/api/ps`).  
Środowisko chmurowe: NVIDIA NIM (`https://integrate.api.nvidia.com/v1`), model `nvidia/nemotron-3.5-super-vl-120b-a12b`.

---

## 1. Zestaw testowy (30 zdjęć z Wikimedia Commons)

Pobrane skryptem `backend/tmp/fetch_eval_images.py` do katalogu ignorowanego przez git (`backend/tmp/eval_images/`):
- **`pcb` (18 zdjęć):** `amplifier_pcb.jpg`, `arduino_mega.jpg`, `arduino_nano.jpg`, `arduino_uno.jpg`, `esp32_board.jpg`, `gpu_pcb.jpg`, `hdd_pcb.jpg`, `laptop_mobo.jpg`, `motherboard_atx.jpg`, `motherboard_ic.jpg` (spód PCB bez elementów), `power_pcb.jpg`, `psu_board2.jpg` (zamknięty zasilacz), `psu_pcb.jpg`, `radio_pcb.jpg`, `raspberry_pi.jpg`, `raspberry_zero.jpg`, `stm32_bluepill.jpg`, `usb_hub_pcb.jpg`.
- **`device` (12 zdjęć):** `atx_psu.jpg`, `audio_amp.jpg`, `cd_player.jpg`, `hdd_label.jpg`, `lab_psu.jpg`, `multimeter.jpg`, `network_switch.jpg`, `oscilloscope.jpg`, `router_tplink.png`, `scanner_printer.jpg`, `soldering_station.jpg`, `thinkpad.jpg`.

---

## 2. Kontekst Ollamy (`OLLAMA_CONTEXT_LENGTH`)

Bez ustawionej zmiennej `OLLAMA_CONTEXT_LENGTH` w `/etc/systemd/system/ollama.service` zapytanie do `GET http://localhost:11434/api/ps` wykazało:
- **`context_length`: `4096`** (mimo że architektura modelu obsługuje `262144`),
- **`size_vram`: `3571890257` B** (~3.33 GiB na karcie 8 GiB).

Przy większych zdjęciach (`1280 px`), prompcie systemowym i odpowiedziach z 6–8 detekcjami domyślne `4096` tokenów jest blisko granicy (w wariancie `v3` dwie odpowiedzi `pcb` zostały ucięte).  
**Zalecenie:** dla lokalnego serwera Ollamy (i profilu `ai-local` w `docker-compose.yml`) ustawić **`OLLAMA_CONTEXT_LENGTH=8192`**, co bezpiecznie mieści się w 8 GB VRAM na RTX 2060 SUPER.

---

## 3. Ewolucja promptów (`v2` → `v4` na 12 zdjęciach)

| Zbiór / Wersja | Poprawny JSON | Zdjęcia z `detections > 0` | Detekcje łącznie (`bbox` / `part` / `ocr`) | Czas min / mediana / max |
|---|---|---|---|---|
| `pcb` `v2` (baseline) | 6/6 | 5/6 | 28 (`28` / `10` / `19`) | 2,3 s / 12,2 s / 35,1 s |
| `pcb` `v3` (pośrednia) | 4/6 (2 ucięte JSON) | — | — | — |
| `pcb` `v4` | **6/6** | 5/6 | 30 (`30` / `7` / `12`) | 2,1 s / 13,0 s / **14,9 s** |
| `device` `v2` (baseline) | 6/6 | 1/6 | 5 (`0` / `0` / `0`) | 2,2 s / 2,4 s / 10,2 s |
| `device` `v4` | **6/6** | **4/6** | 24 (`0` / `0` / `0`) | 2,2 s / 10,2 s / **11,3 s** |

---

## 4. Wyniki `v5` na pełnym zbiorze 30 zdjęć (Ollama vs NVIDIA NIM)

W wersji **`v5`** wprowadzono 3 poprawki:
1. Natywny format ramek **`[x1, y1, x2, y2]` w skali `0..1000`** w `prompts.py` (zamiast `{"x","y","w","h"}` `0..1`).
2. `VLM_DISABLE_THINKING=true` (`chat_template_kwargs: {"enable_thinking": false}` z automatycznym fallbackiem HTTP 400/422 w `vlm_provider.py`), bez którego `nemotron-3.5-super-vl-120b-a12b` wyczerpywał `max_tokens` w polu `reasoning_content` i zwracał puste `content` (w teście 12-zdjęciowym przed poprawką przeszedł tylko 1/6 `pcb`).
3. Sanitacja dosłownych placeholderów (`"null"`, `"none"`, `"n/a"`, `"brak"`, `"nieznany"`, `"unknown"`) do `None` w `schemas.py`.

| Model | Tryb | Poprawny JSON | Z detekcjami | Detekcje (`bbox` / `part` / `ocr`) | Czas min / mediana / max |
|---|---|---|---|---|---|
| **Ollama `qwen3-vl:4b-instruct`** | `pcb` (18) | **17/18** *(1× HTTP 500 repeat limit na `gpu_pcb.jpg`)* | 14/17 | 84 (`84` / `28` / `44`) | 2,2 s / **11,9 s** / 13,6 s |
| **Ollama `qwen3-vl:4b-instruct`** | `device` (12) | **12/12** | **9/12** | 54 (`24` / `0` / `0`) | 2,2 s / **11,1 s** / 12,0 s |
| **NIM `nemotron-3.5-super-vl-120b-a12b`** | `pcb` (18) | **17/18** *(1× ucięty JSON `power_pcb.jpg`)* | 11/17 | 64 (`64` / `15` / `21`) | 2,7 s / **8,5 s** / 48,9 s |
| **NIM `nemotron-3.5-super-vl-120b-a12b`** | `device` (12) | **11/12** *(1× ucięty JSON `oscilloscope.jpg`)* | **9/11** | 54 (`2` / `0` / `0`) | 4,9 s / **8,4 s** / 60,2 s |

### Kluczowe wnioski z inspekcji wizualnej `v4` → `v5`
- **Ogromna poprawa precyzji `bbox` dla `qwen3-vl:4b-instruct`:** zmiana z `{"x","y","w","h"}` `0..1` na natywne `[x1, y1, x2, y2]` `0..1000` sprawiła, że na `amplifier_pcb.jpg` wszystkie 6 ramek (`206800`, 4 kondensatory, białe złącze) trafiają bezpośrednio w elementy, a na `arduino_uno.jpg` ramki ciasno obejmują port USB-B, gniazdo DC, złącze ICSP i kondensator elektrolityczny (wcześniej pływały obok elementów).
- **Jakość OCR vs dyscyplina formatu:**
  - `nemotron-3.5-super-vl-120b-a12b` nadal lepiej rozpoznaje i unika halucynacji (`2068BD`, `ATMEGA328P-PU`, `ATMEGA16U2-MU`), natomiast przy `enable_thinking=false` na części zdjęć potrafi wpisać wielozdaniowy tok myślenia w pole `summary` (co przy `raspberry_pi.jpg` wygenerowało pustą listę `detections`, a przy `power_pcb.jpg` i `oscilloscope.jpg` przekroczyło `max_tokens=1500`).
  - `qwen3-vl:4b-instruct` trzyma krótkie `summary` bardzo stabilnie (29/30 poprawnych JSON-ów), ale na trudnych ujęciach potrafi jeszcze zgadywać pojedyncze `part_number` (np. `TPS7A4700` na Arduino Uno).

---

## 5. Sprawdzone modele NVIDIA NIM (`https://integrate.api.nvidia.com/v1`)

Na podstawie testów z kluczem z `backend/.env` i listy z `GET /v1/models` (31 modeli):
- **VLM:**
  - `nvidia/nemotron-3.5-super-vl-120b-a12b` — aktywny, działa bardzo dobrze z `VLM_DISABLE_THINKING=true`.
  - `google/gemma-3-12b-it` — na testowanym koncie NIM zwraca `HTTP 404 Not Found` (niedostępny pod tym kluczem mimo obecności na liście `/v1/models`).
  - `mistralai/mistral-large-4-1t-a52b` — przyjmuje obrazy, ale ma domyślnie włączone `reasoning_content` (do rozmów lub testów multimodalnych z większym `max_tokens`).
- **LLM do rozmów:** `mistralai/mistral-large-4-1t-a52b`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/nemotron-3-ultra-550b-a55b`.
