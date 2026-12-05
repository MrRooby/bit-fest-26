# API Contract — asystent Q&A (LLM)

Kontrakt HTTP modułu `backend/app/modules/assistant/` dla aplikacji mobilnej (React Native) i backendu FastAPI. Źródło: `docs/llm/plan.md`, sekcja 5. Kod schematów: `backend/app/modules/assistant/schemas.py`, mapowanie błędów: `backend/app/modules/assistant/errors.py`.

## Zasady ogólne

| Zasada | Wartość |
|---|---|
| Prefiks | `/api/assistant` |
| Format | JSON, UTF-8 |
| Autoryzacja | domyślnie brak (endpoint publiczny na hackathon); przy `include_inventory: true` wymagany nagłówek `X-User` z nickiem użytkownika (`users.username`) |
| Limit zapytań | per IP dla `POST /api/assistant/ask` — `ASSISTANT_RATE_LIMIT_PER_MINUTE` (domyślnie `30` req/min, `0` wyłącza limit) |
| Stan | bezstanowy: serwer nie zapisuje pytań ani odpowiedzi; historię rozmowy trzyma aplikacja |
| Moduł opcjonalny | gdy `ASSISTANT_ENABLED=false` albo w trybie chmurowym brak `LLM_API_KEY`, `/status` zwraca `enabled: false`, a `/ask` odpowiada `503` |
| Model | NVIDIA NIM, domyślnie `nvidia/nemotron-3.5-super-vl-120b-a12b`, typowo 2–7 s na odpowiedź |

## `GET /api/assistant/status`

Czy pokazywać czat z asystentem i jakie są limity. Nie woła modelu, zawsze odpowiada `200`.

```json
{
  "enabled": true,
  "provider_type": "cloud",
  "max_question_chars": 1000
}
```

| Pole | Typ | Opis |
|---|---|---|
| `enabled` | bool | `false` = ukryj albo wyszarz czat |
| `provider_type` | `"cloud"` \| `"local"` | `local` dla LLM na tym samym serwerze (np. Ollama) |
| `max_question_chars` | int | limit długości `question` (po obcięciu białych znaków) |
| `knowledge_index` | obiekt, opcjonalny | stan wspólnego indeksu wiedzy; pole pominięte, gdy indeks nie działa (brak `DATABASE_URL`, testy z atrapą wiedzy) |

Pole `knowledge_index` (tylko diagnostyka, aplikacja nie musi go czytać):

```json
"knowledge_index": {
  "symbolic_ready": true,
  "semantic_enabled": true,
  "semantic_ready": true,
  "components": 18900,
  "devices": 50,
  "instructions": 11,
  "vectors": 18970,
  "embedding_model": "bge-m3",
  "last_refresh_at": "2026-12-05T12:05:00Z"
}
```

`symbolic_ready` = Warstwa A (numery części, urządzenia, BOM) załadowana; `semantic_ready` = Warstwa B (embeddingi, `RAG_ENABLED=true`) gotowa. Gdy Warstwa B nie działa, asystent szuka jak dawniej: numery części przez Warstwę A, słowa ogólne w SQL.

## `POST /api/assistant/ask`

### Żądanie

Opcjonalny nagłówek HTTP:
- `X-User`: nick użytkownika (`users.username`) — **wymagany**, gdy `include_inventory: true`. Brak lub pusty nagłówek przy `include_inventory: true` zwraca `401 unauthorized`; nieznany nick (przy aktywnym `MariaDBKnowledgeLookup` / `InventoryKnowledgeLookup`) zwraca `404 user_not_found`.

```json
{
  "question": "Mam monotron DELAY, co z niego wyjąć?",
  "component_id": null,
  "device_id": 42,
  "include_inventory": false,
  "history": [
    {"role": "user", "content": "Cześć"},
    {"role": "assistant", "content": "Cześć! W czym pomóc?"}
  ]
}
```

| Pole | Typ | Wymagane | Reguły |
|---|---|---|---|
| `question` | string | tak | po obcięciu spacji: 1..`max_question_chars` znaków |
| `component_id` | int \| null | nie | `components.id` z bieżącego ekranu aplikacji, `>= 1` |
| `device_id` | int \| null | nie | `devices.id` z bieżącego ekranu aplikacji, `>= 1` |
| `include_inventory` | bool | nie | domyślnie `false`; `true` dołącza zapas użytkownika (`X-User`) i projekty DIY wykonalne / z brakiem 1–2 części |
| `scan_context` | ScanContext \| null | nie | opcjonalny kontekst ostatniego skanu VLM (`device_id`, `device_name`, `part_numbers`, `summary`) |
| `history` | lista | nie | domyślnie `[]`, szczegóły niżej |

Nieistniejące `component_id` / `device_id` nie są błędem: asystent odpowiada bez tego kontekstu. Przy błędzie bazy danych podczas sprawdzania `X-User` lub zapasu asystent loguje ostrzeżenie i odpowiada bez kontekstu zapasu.

**`history`**: wcześniejsze wymiany z tej rozmowy, od najstarszej.
- Elementy: `{"role": "user" | "assistant", "content": string}`, `content` niepusty.
- Kolejność: `user`, `assistant`, `user`, `assistant`, …: zaczyna się od `user`, kończy na `assistant`. Bieżące pytanie idzie w `question`, nie w `history`.
- Najwyżej 40 elementów i 8000 znaków na element. Serwer i tak bierze do modelu tylko najnowsze pełne pary mieszczące się w `ASSISTANT_MAX_HISTORY_TURNS` (domyślnie 6 wiadomości) i `ASSISTANT_MAX_HISTORY_CHARS` (domyślnie 4000 znaków). Wystarczy wysyłać kilka ostatnich wymian.

### Odpowiedź `200`

```json
{
  "answer": "Z bazy Elektroświadomości wynika, że Korg monotron DELAY zawiera m.in. ...",
  "sources": [
    {"type": "device", "id": 42, "title": "Korg monotron DELAY", "url": "https://..."},
    {"type": "instruction", "id": 7, "title": "Echo (delay) na PT2399", "url": null}
  ],
  "warnings": [
    "Napięcie sieciowe 230 V zagraża życiu. Pracuj tylko przy urządzeniu odłączonym od gniazdka."
  ],
  "model": "private/nvidia/nemotron-3.5-super-120b-a12b"
}
```

| Pole | Typ | Opis |
|---|---|---|
| `answer` | string | odpowiedź po polsku jako zwykły tekst, bez Markdown (listy jako linie zaczynające się od „- ”). Bez bloków `<think>` |
| `sources` | lista | rekordy z bazy przekazane modelowi jako kontekst (w tym instrukcje DIY z trybu `include_inventory`). Może być pusta |
| `sources[].type` | `"component"` \| `"device"` \| `"instruction"` \| `"inventory_item"` | dla projektów DIY z zapasu zwracane są rekordy `"instruction"`; `"inventory_item"` jest typem zarezerwowanym |
| `sources[].id` | int | id rekordu w tabeli odpowiadającej `type` |
| `sources[].title` | string | gotowy tekst do wyświetlenia |
| `sources[].url` | string \| null | dokumentacja z bazy: `manufacturer_doc_url`, a dla komponentu zapasowo `alldatasheet_url`. Nigdy nie pochodzi od modelu |
| `warnings` | lista stringów | stałe ostrzeżenia bezpieczeństwa wykryte deterministycznie (230 V, zasilacze impulsowe, kondensatory WN, Li-ion/Li-Po, mikrofalówki/CRT, duże prądy). Może być pusta |
| `model` | string | identyfikator modelu zwrócony przez dostawcę, do diagnostyki |

### Błędy

Wszystkie błędy mają format `{"error": "<kod>", "message": "<komunikat po polsku dla użytkownika>"}`.

| HTTP | `error` | Kiedy | Co robi aplikacja |
|---|---|---|---|
| 401 | `unauthorized` | `include_inventory: true` bez nagłówka `X-User` (lub z pustym) | poproś o wybranie/podanie użytkownika w aplikacji |
| 404 | `user_not_found` | `include_inventory: true`, a nick z `X-User` nie istnieje w `users` | pokaż `message`, nie ponawiaj |
| 422 | `validation_error` | puste lub za długie `question`, zła kolejność `history`, zły typ pola | pokaż `message`, nie ponawiaj |
| 429 | `rate_limited` | przekroczony lokalny limit per IP (`ASSISTANT_RATE_LIMIT_PER_MINUTE`, domyślnie 30/min) | ponów po `Retry-After` sekundach |
| 503 | `assistant_disabled` | moduł wyłączony albo brak klucza API w trybie chmurowym | ukryj czat, odśwież `/status` |
| 503 | `assistant_busy` | limit zapytań u NVIDIA (429) albo wszystkie sloty zajęte | ponów po `Retry-After` sekundach, jeśli nagłówek jest. Bez nagłówka po ok. 5 s |
| 502 | `assistant_upstream_error` | błąd dostawcy (5xx, 410 wycofany model, zła odpowiedź) | pokaż `message`, ponowienie ręczne |
| 504 | `assistant_timeout` | model nie odpowiedział w `LLM_TIMEOUT_SECONDS` (domyślnie 45 s) | pokaż `message`, ponowienie ręczne |

`message` nigdy nie zawiera szczegółów odpowiedzi dostawcy LLM. Te trafiają tylko do logów serwera.

## Wskazówki dla aplikacji mobilnej

- **Timeout klienta:** co najmniej 75 s. Serwer może czekać do 15 s na wolny slot i do 45 s na model.
- **Ostrzeżenia:** `warnings` pokazuj wyraźnie, osobno od `answer`, np. jako banner nad odpowiedzią.
- **Źródła:** `sources` jako lista pod odpowiedzią. Dotknięcie otwiera ekran komponentu, urządzenia lub instrukcji po `id`, a `url` otwiera dokumentację w podglądzie (AllDatasheet tylko podgląd, zgodnie z `PLAN.md`).
- **Historia:** aplikacja sama trzyma rozmowę i wysyła ostatnie wymiany w `history`. Po `422` z powodu kolejności sprawdź, czy ostatni element to `assistant`.
- **Kontekst ekranu i skanu VLM:** z ekranu komponentu lub urządzenia wysyłaj jego id w `component_id` / `device_id`. Po identyfikacji VLM (`/api/identification/identify`) przekaż `scan_context` (`device_id`, `device_name`, `part_numbers`, `summary`), aby asystent automatycznie wciągnął wykryte układy i powiązane instrukcje DIY.
- **Offline:** asystent wymaga połączenia z serwerem (`PLAN.md`, tryb offline).

## Uwaga: nazwy kodów błędów

Moduł VLM używa prefiksu `ai_` (`ai_disabled`, `ai_busy`, `ai_upstream_error`, `ai_timeout`). Asystent używa `assistant_` zgodnie z `docs/llm/plan.md`. Jeśli zespół woli wspólne kody, zmiana dotyczy tylko `errors.py` i tego dokumentu.
