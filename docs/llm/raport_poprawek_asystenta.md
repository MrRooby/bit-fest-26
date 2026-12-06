# Asystent LLM: raport poprawek

Stan na 2026-12-05, branch `kamil_ai`.

## 1. Podsumowanie

Asystent odpowiada ogólnikowo, bo przy większości pytań nie dostaje żadnych danych z bazy. Wyszukiwanie reaguje tylko na numery części, czyli słowa zawierające literę i cyfrę (np. `NE555`). W teście na 10 typowych pytaniach słowa kluczowe wyciągnęło tylko z 2. Model dostaje wtedy „Brak pasujących danych w bazie”, a prompt każe mu się asekurować i odsyłać do dokumentacji.

Druga przyczyna leży we frontendzie. Błędy LLM są cicho połykane i zastępowane szablonem „Kwa! Przeszukałem bazę…”. Ten szablon trafia potem do historii rozmowy jako odpowiedź asystenta. Czat obiecuje też „ceny i ogłoszenia” oraz „wyceny od–do”, a model tych danych nie dostaje.

Priorytety:

1. Wyszukiwanie w bazie po zwykłych słowach (kategorie, nazwy, opisy, synonimy), nie tylko po numerach części.
2. Uczciwa obsługa błędów i historii we frontendzie.
3. Prompt, który określa, jak ma wyglądać konkretna odpowiedź.
4. Spójny zakres: albo model dostaje ogłoszenia i ceny, albo UI przestaje je obiecywać.

## 2. Jak system działa teraz

```
Frontend (app.js handleDuckChatSubmit)
  ├─ POST /api/assistant/ask  { question, history (ostatnie 8), include_inventory: true }
  └─ równolegle: matchRealListingsForQuery(query)  ← tylko w przeglądarce, model tego nie widzi

Backend (assistant/service.py AssistantService.ask)
  1. trim_history: max 6 wiadomości / 4000 znaków
  2. lookup():
       extract_search_terms(pytanie)        ← regex: tylko słowa z literą i cyfrą
       extract_search_terms(ostatnie pytanie z historii)
       → search_components(terms)           ← INSTR po part_number / name
       → search_devices(terms, text=pytanie) ← lub nazwa modelu ≥ 4 znaki w pytaniu
       → find_instructions(id komponentów)
       → get_user_inventory_summary(user)   ← zawsze, gdy użytkownik zalogowany
  3. KnowledgeContext → tekst ≤ 6000 znaków, opisy ucięte do 400 znaków
  4. build_messages: system prompt + historia + <dane_referencyjne> + <pytanie>
  5. LLM: nvidia/nemotron-3.5-super-vl-120b-a12b (NIM), temp. 0.2, max 1200 tokenów, bez thinking
  6. detect_safety_warnings (regexy) → AskResponse { answer, sources, warnings, model }

Frontend
  - wyświetla answer przez textContent (markdown jako surowy tekst)
  - wyświetla sources jako tagi
  - ignoruje warnings
  - pod odpowiedzią pokazuje 4 ogłoszenia z matchRealListingsForQuery
```

Kluczowe miejsca w kodzie:

| Element | Plik |
| --- | --- |
| Wyciąganie słów kluczowych | `backend/app/modules/assistant/service.py` (`extract_search_terms`, ok. linii 89) |
| Pre-lookup w bazie | `backend/app/modules/assistant/service.py` (`_lookup`, linie 536–627) |
| Zapytania SQL | `backend/app/modules/assistant/mariadb_knowledge.py` (`search_components`, `search_devices`) |
| Prompt systemowy | `backend/app/modules/assistant/ai/prompts.py` (linie 14–49) |
| Konfiguracja modelu | `backend/app/modules/assistant/config.py` |
| Czat we frontendzie | `frontend/app.js` (`handleDuckChatSubmit`, ok. linii 607) |
| Dopasowanie ogłoszeń i „wyceny” | `frontend/app.js` (`matchRealListingsForQuery`, linie 565–605) |
| Wywołanie API | `frontend/api.js` (`askAssistant`, linie 294–306) |

## 3. Czego oczekują użytkownicy

Użytkownik pisze zwykłym językiem i oczekuje odpowiedzi opartej na danych z aplikacji. Wynik w kolumnie „Słowa kluczowe dziś” pochodzi z uruchomienia `extract_search_terms` na tych pytaniach.

| Pytanie | Czego oczekuje użytkownik | Słowa kluczowe dziś | Efekt |
| --- | --- | --- | --- |
| Co wartościowego wyjmę ze starej drukarki? | Lista części (silniki krokowe, zasilacz, czujniki) i co z nich zbudować | brak | Odpowiedź z ogólnej wiedzy |
| Mam zasilacz ATX, co z niego odzyskam? | Konkretne podzespoły, ostrzeżenie o kondensatorach | brak | Ogólna odpowiedź, ostrzeżenie dodane |
| Do czego mogę użyć silnika krokowego? | Instrukcje z bazy, w których jest silnik | brak | Brak instrukcji z bazy |
| Mam Arduino Uno i kilka diod LED, co zbuduję? | Projekty z bazy pasujące do tych części | brak | Brak projektów, chyba że są w zapasie użytkownika |
| Co to jest kondensator 100uF 25V? | Krótkie wyjaśnienie i zastosowania | brak (wartości z jednostką są odrzucane) | Odpowiedź z ogólnej wiedzy, zwykle poprawna |
| Rozbieram mikrofalówkę Samsung, co jest w środku? | Lista części i mocne ostrzeżenie | brak | Ostrzeżenie dodane, bez danych z bazy |
| a jak go bezpiecznie wylutować? | Nawiązanie do poprzedniego pytania | brak | Kontekst poprzedniego pytania tracony |
| Czy z płyty głównej coś się przyda? | Lista części z płyt głównych w bazie | brak | Odpowiedź z ogólnej wiedzy |
| Czym zastąpić NE555? | Zamienniki i dane komponentu z bazy | `NE555` | Działa: komponent i instrukcja z bazy |
| Ile kosztuje ESP32 na rynku? | Cena i ogłoszenia | `ESP32` | Komponent z bazy tak, ceny i ogłoszeń model nie dostaje |

Wniosek: dobrze obsługiwane są tylko pytania z numerem części. Właśnie takich pytań użytkownicy zadają najmniej.

## 4. Problemy

### 4.1. Wyszukiwanie w bazie (backend) — przyczyna główna

1. **Tylko numery części.** `extract_search_terms` bierze wyłącznie tokeny z literą i cyfrą. Słowa „drukarka”, „zasilacz”, „silnik krokowy”, „płyta główna” są pomijane. A w bazie są do tego dane: `components.category` ma stały słownik (`silnik`, `czujnik`, `zasilanie`, `kondensator`…, zob. `DB.md`), a `devices.category` i `description` też istnieją.
2. **Urządzenia tylko po dokładnej nazwie.** `search_devices` w trybie tekstowym dopasowuje urządzenie, tylko gdy jego model lub nazwa handlowa (min. 4 znaki) występuje w pytaniu. „Drukarka HP” nie znajdzie urządzenia z kategorią „drukarka”, bo kategoria i opis nie są przeszukiwane.
3. **Brak przeszukiwania instrukcji po treści.** `find_instructions` szuka instrukcji tylko przez ID znalezionych komponentów. Pytanie „co zbuduję z diod LED” nie trafi w instrukcję, jeśli najpierw nie znajdzie się komponent.
4. **Kontynuacje rozmowy.** Z historii brane są tylko numery części z ostatniego pytania. Pytania typu „a jak go wylutować?” tracą temat.
5. **Zapas użytkownika zawsze w kontekście.** Frontend zawsze wysyła `include_inventory: true`. Zapas i projekty z zapasu trafiają do kontekstu przy każdym pytaniu, także niezwiązanym. Przy pustym wyniku wyszukiwania zapas bywa jedynym kontekstem i model zaczyna mówić o nim zamiast o pytaniu.
6. **Ścinanie opisów.** Opis każdego rekordu ma limit 400 znaków, a instrukcja pokazuje tylko „fragment”. Model nie dostaje kroków instrukcji, więc nie może ich konkretnie streścić.

### 4.2. Prompt (backend)

Prompt w `ai/prompts.py` opisuje głównie, czego modelowi nie wolno. Nie mówi, jak ma wyglądać dobra odpowiedź.

1. „Odpowiadasz rzeczowo i zwięźle” plus obowiązek oznaczania wiedzy ogólnej jako „do sprawdzenia w dokumentacji” daje odpowiedzi pełne zastrzeżeń.
2. Brak wskazówek co do treści: wymienić konkretne komponenty, ich zastosowanie, wskazać instrukcje z bazy po tytule, podać kroki.
3. Brak zakazu markdownu. Frontend wyświetla odpowiedź przez `textContent`, więc `**`, `###` i `-` widać dosłownie.
4. Prompt nie zna persony czatu („AI Kaczka”). To kwestia stylu, nie poprawności, ale UI i odpowiedzi brzmią inaczej.
5. Prompt każe dopisywać ostrzeżenia, a backend i tak dodaje deterministyczne `warnings`. Gdyby frontend je pokazywał, ostrzeżenia byłyby podwójne. Dziś frontend ich nie pokazuje, więc ostrzeżenia są tylko w tekście modelu.

### 4.3. Frontend

1. **Ciche błędy.** `API.askAssistant(...).catch(() => null)` (`app.js`, linia 635) połyka timeouty (504), zajętość (503), limit (429) i błędy upstreamu (502). Użytkownik widzi szablon „Kwa! Przeszukałem bazę…” i myśli, że to odpowiedź.
2. **Szablon w historii.** Linie 647–648 zapisują do `duckChatHistory` tekst szablonu jako odpowiedź asystenta. Przy następnym pytaniu model dostaje go jako własną wcześniejszą wypowiedź.
3. **Ogłoszenia zawsze pokazane.** `matchRealListingsForQuery` zawsze zwraca 4 ogłoszenia, nawet gdy żadne słowo nie pasuje (wynik 0). Użytkownik widzi przypadkowe oferty pod odpowiedzią.
4. **Zmyślone wyceny.** „Widełki” to cena ×0,8 do ×1,25, a gdy nie ma ceny, stałe wartości 18, 90 lub 25 zł. Stan (54% albo 88%) wynika z regexu na słowach „uszkodz/zbity/napraw”. Użytkownik bierze to za realną wycenę.
5. **Brak powiązania ze skanerem.** API przyjmuje `component_id` i `device_id`, a `askAssistant` w `api.js` ich nie wysyła. Po rozpoznaniu części przez VLM czat nie wie, o co chodzi (opisane w `docs/llm/wymagania_llm.md`, sekcja 5, ale niezrobione).
6. **`warnings` ignorowane.** Backend zwraca ostrzeżenia bezpieczeństwa, frontend ich nie renderuje.
7. **Tryb wyłączonego LLM wygląda jak działający.** Gdy `assistantStatus.enabled = false`, każda odpowiedź to szablon. Status „ONLINE · BAZA OGŁOSZEŃ” nie mówi jasno, że asystent AI nie działa.

### 4.4. Zakres i oczekiwania

`PLAN.md` mówi: asystent „pomaga zidentyfikować urządzenie i obecne w nim wartościowe komponenty”. UI czatu obiecuje więcej: ceny, ogłoszenia, wyceny od–do. Model nie ma dostępu do ogłoszeń ani do modułu `prices`. To główne źródło rozjazdu między oczekiwaniem a odpowiedzią przy pytaniach o ceny.

## 5. Plan poprawek

Kolejność według wpływu na jakość odpowiedzi.

### Krok 1. Wyszukiwanie po zwykłych słowach (backend, największy wpływ)

Pliki: `service.py`, `knowledge.py`, `mariadb_knowledge.py`, testy w `backend/tests/assistant/`.

- Dodać wyciąganie słów ogólnych: tokenizacja pytania, odrzucenie stop-słów, proste sprowadzanie polskich odmian do rdzenia (np. obcięcie końcówek: „drukarki” → „drukark”, „krokowego” → „krokow”).
- Dodać słownik synonimów słowo → kategoria, np. „silnik krokowy”, „stepper” → `silnik`; „zasilacz”, „ładowarka” → `zasilanie`; „kondensator”, „elektrolit” → `kondensator`. Kategorie komponentów są stałe (`DB.md`), więc słownik jest mały.
- W `search_devices` i `search_components` szukać też po `category`, `name` i `description` (`LIKE` po rdzeniu albo indeks `FULLTEXT` w MariaDB). Wyniki po numerze części nadal pierwsze.
- Dodać wyszukiwanie instrukcji po tytule i treści, nie tylko przez ID komponentów.
- Dla kontynuacji: gdy bieżące pytanie nic nie znajduje, użyć rekordów znalezionych dla poprzedniego pytania z historii (dziś są tylko numery części).

Kryterium akceptacji: dla 10 pytań z sekcji 3 co najmniej 8 dostaje niepusty kontekst z bazy (przy bazie demo z `backend/scripts/assistant_demo_data.json`). Dodać to jako test w `test_assistant_eval.py`.

### Krok 2. Obsługa błędów i historii (frontend)

Plik: `frontend/app.js`, `frontend/api.js`.

- Nie połykać błędów: rozróżnić „LLM wyłączony”, „zajęty, spróbuj za N s” (503 + `Retry-After`), „timeout” (504) i „limit zapytań” (429). Pokazać krótki komunikat zamiast szablonu.
- Do `duckChatHistory` zapisywać tylko prawdziwe odpowiedzi modelu. Przy błędzie nie dopisywać pary user/assistant.
- Wyświetlać `warnings` jako osobny blok pod odpowiedzią.
- Gdy LLM jest wyłączony, mówić to wprost w statusie czatu.

Kryterium akceptacji: przy wyłączonym LLM albo symulowanym 504 użytkownik widzi komunikat o błędzie, a kolejne pytanie nie wysyła szablonu w historii.

### Krok 3. Prompt (backend)

Plik: `backend/app/modules/assistant/ai/prompts.py`, podbić `PROMPT_VERSION` do `v2`, zaktualizować `test_assistant_prompts.py`.

- Dopisać, jak ma wyglądać odpowiedź: najpierw konkretna odpowiedź, potem lista części lub kroków, potem odesłanie do instrukcji z bazy po tytule.
- Złagodzić asekurację: oznaczać wiedzę ogólną jednym zdaniem na końcu, nie przy każdym punkcie. Zakaz zmyślania parametrów zostaje.
- Zakazać markdownu: zwykły tekst, listy jako linie zaczynające się od „- ”, bez `**` i `#`. Alternatywnie frontend renderuje markdown, ale to większa zmiana.
- Ostrzeżenia zostawić w `warnings` (deterministyczne). W prompcie: jedno zdanie ostrzeżenia, bez powtarzania długich formułek.

Kryterium akceptacji: przegląd ręczny przez `backend/scripts/eval_llm.py` na pytaniach z sekcji 3. Odpowiedzi wymieniają konkretne części i instrukcje z bazy, gdy są w kontekście.

### Krok 4. Zapas użytkownika tylko gdy potrzebny

Pliki: `frontend/api.js` albo `service.py`.

- Wysyłać `include_inventory: true` tylko przy pytaniach o „mój zapas”, „co zbuduję”, „co mam” (prosta heurystyka na froncie albo w backendzie).
- Alternatywa: zostawić `true`, ale w backendzie dodawać zapas na końcu kontekstu i tylko wtedy, gdy pytanie go dotyczy.

### Krok 5. Powiązanie ze skanerem

Pliki: `frontend/api.js`, `frontend/app.js`.

- `askAssistant` przyjmuje opcjonalne `componentId` i `deviceId` i wysyła je jako `component_id` i `device_id`.
- Po wyniku VLM przycisk „Zapytaj kaczkę o tę część” otwiera czat z tym ID.

### Krok 6. Ogłoszenia i ceny — zależne od decyzji zespołu (sekcja 6)

- Wariant A (bez rozszerzania zakresu): zmienić teksty UI („ceny, ogłoszenia, wyceny od–do”) na zgodne z zakresem asystenta. Ogłoszenia pod odpowiedzią pokazywać tylko przy dopasowaniu (wynik > 0). Usunąć zmyślone widełki i procenty stanu albo opisać je jako szacunek.
- Wariant B (rozszerzenie): backend dodaje do kontekstu aktywne ogłoszenia i medianę ceny z modułu `prices` dla znalezionych komponentów. Model może wtedy mówić o cenach na podstawie danych.

## 6. Decyzje do podjęcia przez zespół

Podjęte 2026-12-05:

- Ceny i ogłoszenia: wariant A, dopasować UI do zakresu asystenta.
- Wyszukiwanie: `LIKE` z rdzeniami słów, bez zmian schematu.
- Markdown: zakaz w prompcie.
- Persona: prompt w stylu „AI Kaczki”.

Lista pytań, z których wynikły te decyzje:

1. **Ceny i ogłoszenia w asystencie.** `PLAN.md` ich nie obejmuje. Wariant A (dostosować UI do zakresu) czy B (rozszerzyć asystenta)? B wymaga zgody na zmianę zakresu.
2. **Wyszukiwanie: `LIKE` z rdzeniami czy indeks `FULLTEXT`.** `FULLTEXT` jest szybszy i lepiej rankuje, ale wymaga zmiany schematu w `DB.md`, a self-hosting zakłada „bez migracji”.
3. **Markdown w odpowiedziach.** Zakazać w prompcie (prościej) czy renderować we frontendzie (ładniej, ale trzeba sanityzować HTML)?
4. **Persona „AI Kaczki”.** Czy prompt ma przyjąć ten styl, czy asystent zostaje neutralny, a persona jest tylko w UI?
5. **Model.** Teraz `nemotron-3.5-super-vl-120b-a12b` (model wizyjny używany do tekstu). Po krokach 1–3 warto porównać z zapasowym `nemotron-3.5-lightning-30b-a3b` na tych samych pytaniach. Słabe odpowiedzi wynikają głównie z braku kontekstu, nie z modelu.
