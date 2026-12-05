# Etap 4 — Docker Compose, self-hosting i przyszła rozbudowa

Powrót do indeksu: [Plan wdrożenia](./plan_wdrozenia.md) | Poprzedni: [Etap 3](./etap_3_frontend_rn.md)

---

## 1. Cel etapu

Przygotowanie prostego, niezawodnego wdrożenia w **Docker Compose** obsługującego zarówno główny serwer projektu, jak i **self-hosting przez społeczność** (zgodnie z `PLAN.md`) — w tym działanie całkowicie bez GPU oraz bez uruchomionego AI.

---

## 2. Zmienne środowiskowe modułu (`.env`)

| Zmienna | Domyślna wartość | Opis |
|---|---|---|
| `IDENTIFICATION_ENABLED` | `false` | Główny wyłącznik modułu. Gdy `false`, backend nie wymaga żadnej usługi VLM. |
| `VLM_PROVIDER` | `openai_compatible` | Identyfikator providera. |
| `VLM_BASE_URL` | `http://ollama:11434/v1` | Adres bazowy API OpenAI-compatible (Ollama, vLLM w Colabie, OpenRouter, Gemini). |
| `VLM_API_KEY` | `ollama` | Klucz API (dla lokalnej Ollamy dowolny niepusty ciąg). |
| `VLM_MODEL` | `qwen3-vl:4b-instruct` | Nazwa/tag modelu w docelowym API (wariant `-instruct` wyłącza tryb *thinking*). |
| `VLM_TIMEOUT_SECONDS` | `60` | Limit czasu pojedynczego żądania inferencji. |
| `VLM_MAX_CONCURRENCY` | `1` | Maksymalna liczba równoległych analiz VLM (`1` chroni lokalne 8 GB VRAM przed OOM). |
| `IDENTIFICATION_MAX_IMAGE_MB` | `10` | Maksymalny rozmiar uploadowanego zdjęcia. |
| `IDENTIFICATION_MAX_IMAGE_PX` | `1280` | Docelowy maksymalny dłuższy bok zdjęcia po przeskalowaniu przed wysyłką do VLM. |
| `IDENTIFICATION_RETENTION_DAYS` | `30` | Czas przechowywania metadanych skanów w MariaDB (zdjęcia są usuwane od razu po inferencji). |
| `IDENTIFICATION_TMP_DIR` | `/tmp/identification` | Katalog tymczasowy na pojedyncze zdjęcie w trakcie inferencji. |

---

## 3. Cztery gotowe tryby uruchomienia

Dzięki profilom w `docker-compose.yml` (`profiles: ["ai-local"]` dla kontenera Ollamy) główny backend, MariaDB i reszta aplikacji startują zawsze tak samo, a VLM podpina się konfiguracją.

### Tryb 1 — Moduł wyłączony (serwer bez AI / minimalny self-hosting)
```env
IDENTIFICATION_ENABLED=false
```
- Start: `docker compose up -d` (bez kontenera Ollama).
- `GET /api/identification/status` zwraca `{"enabled": false}`.
- Market, mapa, społeczność, instrukcje i baza komponentów działają w 100% normalnie.

### Tryb 2 — Lokalny self-hosting z GPU 8 GB (`qwen3-vl:4b-instruct`)
```env
IDENTIFICATION_ENABLED=true
VLM_BASE_URL=http://ollama:11434/v1
VLM_API_KEY=ollama
VLM_MODEL=qwen3-vl:4b-instruct
VLM_MAX_CONCURRENCY=1
IDENTIFICATION_MAX_IMAGE_PX=1280
```
- Start z profilem lokalnego GPU: `docker compose --profile ai-local up -d`.
- Jednorazowe pobranie wag do wolumenu Ollamy: `docker compose exec ollama ollama pull qwen3-vl:4b-instruct`.
- Jeśli Ollama działa bezpośrednio na hoście (poza Dockerem), na Linuksie w Compose wystarczy `extra_hosts: ["host.docker.internal:host-gateway"]` i `VLM_BASE_URL=http://host.docker.internal:11434/v1`.
- Schemat bazy modułu (`db/02_identification.sql`) można opcjonalnie zamontować do `/docker-entrypoint-initdb.d/` obok głównego `db/schema.sql`.

### Tryb 3 — Środowisko dev / demo na Google Colab (L4 24 GB / A100)
W notebooku Colab uruchamiasz `vLLM` lub `Ollama` z mocniejszym modelem (np. `Qwen/Qwen3-VL-32B-Instruct-AWQ`) oraz szybki tunel `cloudflared tunnel --url http://localhost:8000`, po czym w `.env` ustawiasz:
```env
IDENTIFICATION_ENABLED=true
VLM_BASE_URL=https://<losowy-adres>.trycloudflare.com/v1
VLM_API_KEY=colab-secret-lub-brak
VLM_MODEL=Qwen/Qwen3-VL-32B-Instruct-AWQ
VLM_MAX_CONCURRENCY=2
```
- Zero zmian w kodzie, świetna jakość na prezentacje i testy porównawcze.

### Tryb 4 — Chmurowe API (self-hosting bez własnego GPU)
Np. **OpenRouter** lub **Google Gemini (płatny billing pod produkcję w EOG/UE)**:
```env
IDENTIFICATION_ENABLED=true
VLM_BASE_URL=https://openrouter.ai/api/v1
VLM_API_KEY=sk-or-...
VLM_MODEL=qwen/qwen2.5-vl-72b-instruct
VLM_MAX_CONCURRENCY=4
```
*(albo analogiczny endpoint OpenAI-compatible Gemini API z `gemini-2.5-flash`)*.

---

## 4. Checklista weryfikacji odporności i degradacji

Przed uznaniem wdrożenia za gotowe należy sprawdzić poniższe scenariusze awaryjne:
- [ ] **Wyłączony kontener Ollama / zerwany tunel Colab przy `IDENTIFICATION_ENABLED=true`:**
  - Pozostałe endpointy aplikacji (użytkownicy, baza komponentów, instrukcje, mapa, market) działają bez opóźnień i błędów.
  - Nowy skan przechodzi bezpiecznie na status `failed` z czytelnym komunikatem, a plik tymczasowy jest usunięty z `/tmp/identification`.
- [ ] **Restart kontenera backendu w trakcie analizy:**
  - Przy ponownym starcie `lifespan` czyści pozostałe pliki w `/tmp/identification` i oznacza zawieszone skany `processing` jako `failed`.
- [ ] **Puste lub niepoprawne zdjęcie:**
  - Odrzucane synchronicznie kodem `413` / `415` przed zapisem w bazie i przed wywołaniem VLM.
- [ ] **Czyszczenie 30-dniowe:**
  - Po usunięciu skanów starszych niż 30 dni potwierdzone komponenty w `components` działają bez błędów i mają zachowane wszystkie pola.

---

## 5. Opcjonalna ścieżka rozbudowy po MVP (poza zakresem startowym)

Architektura z Etapu 1 (`IdentificationProvider` + `datasheet.py`) pozwala bez przebudowy dodać w przyszłości:
1. **Oficjalne API dokumentacji producentów:** podpięcie darmowych kluczy **Mouser Search API** lub **DigiKey API** w `datasheet.py`, aby automatycznie pozyskiwać oficjalne PDF-y producentów jeszcze przed odesłaniem użytkownika do AllDatasheet.
2. **Dwuetapowa detekcja na bardzo gęstych płytkach PCB:** jeśli testy na `qwen3-vl:4b-instruct` pokażą gorszy odczyt na gęstych płytach głównych, za tym samym interfejsem `IdentificationProvider` można dodać lekki pre-krok wykrywania układów IC (np. `ParsaVictor/pcb-component-detection-yolo26`) i wycinania powiększonych cropów dla VLM lub pomocniczy lokalny `PaddleOCR`.
