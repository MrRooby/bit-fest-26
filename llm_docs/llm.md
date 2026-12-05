
# Rekomendacje: integracja LLM z aplikacją do elektroniki

## 1. Rekomendowana architektura

Zbuduj asystenta AI jako warstwę backendową pomiędzy aplikacją a modelem językowym. Nie łącz frontendu bezpośrednio z API dostawcy LLM.

Główne elementy:

- **Frontend aplikacji** – chat, magazyn komponentów, projekty, schematy i historia rozmów.
- **Backend / AI Orchestrator** – uwierzytelnianie, zarządzanie kontekstem, wybór narzędzi, kontrola dostępu i walidacja odpowiedzi.
- **LLM** – rozumienie pytań, planowanie działań, wyjaśnianie i generowanie opisów projektów.
- **Baza relacyjna** – komponenty, parametry, magazyny użytkowników, projekty i połączenia.
- **RAG** – wyszukiwanie w datasheetach, dokumentacji, notach aplikacyjnych i poradnikach.
- **Wyszukiwanie internetowe** – aktualne informacje i dokumentacja spoza lokalnej bazy.
- **Moduł walidacji technicznej** – niezależne sprawdzanie parametrów, połączeń i ograniczeń elektrycznych.

Zalecany przepływ:

1. Frontend wysyła pytanie do backendu.
2. Backend uwierzytelnia użytkownika i pobiera kontekst rozmowy.
3. LLM rozpoznaje intencję i decyduje, jakich danych potrzebuje.
4. Backend wykonuje odpowiednie narzędzia: zapytania do bazy, RAG, kalkulatory lub wyszukiwanie internetowe.
5. LLM przygotowuje odpowiedź na podstawie otrzymanych danych.
6. Moduł walidacji sprawdza krytyczne informacje techniczne.
7. Backend zwraca odpowiedź wraz ze źródłami, ostrzeżeniami i wynikami narzędzi.

## 2. Rekomendowany stos technologiczny

| Obszar | Rekomendacja |
|---|---|
| Model językowy | OpenAI API |
| Interfejs modelu | Responses API |
| Integracja z funkcjami backendu | Function Calling |
| Backend | Python + FastAPI |
| Baza danych | PostgreSQL |
| Wyszukiwanie wektorowe | pgvector |
| Dokumenty i RAG | własny pipeline RAG lub OpenAI File Search |
| Cache i kolejki | Redis, opcjonalnie Celery |
| Streaming odpowiedzi | SSE |
| Schematy | SVG, CircuitikZ lub integracja z KiCad |

Na początek wystarczy Responses API, Function Calling, PostgreSQL i podstawowy RAG. Redis, kolejki i rozbudowany system agentowy można dodać później.

## 3. Oddziel trzy źródła wiedzy

### 3.1. Dane strukturalne – baza SQL

Przechowuj tutaj:

- katalog komponentów;
- parametry elektryczne i mechaniczne;
- producentów i numery katalogowe;
- pinouty i typy obudów;
- stan magazynowy użytkownika;
- projekty i wymagane komponenty;
- relacje między komponentami i projektami.

Dane liczbowe i magazynowe powinny być pobierane z bazy, a nie odtwarzane przez model.

### 3.2. Wiedza dokumentacyjna – RAG

Dodawaj do indeksu:

- datasheety producentów;
- noty aplikacyjne;
- dokumentację mikrokontrolerów i modułów;
- instrukcje obsługi;
- schematy referencyjne;
- własne poradniki i sprawdzone projekty.

Każdy fragment dokumentu powinien zachowywać metadane:

- producent;
- numer komponentu;
- wersja dokumentu;
- data publikacji;
- numer strony;
- adres źródła.

### 3.3. Aktualna wiedza – wyszukiwanie internetowe

Uruchamiaj wyszukiwanie internetowe wtedy, gdy pytanie dotyczy nowych komponentów, aktualizacji dokumentacji lub informacji, których nie ma w lokalnej bazie.

Preferuj źródła producentów i oficjalną dokumentację. Pokazuj użytkownikowi źródła i datę ich sprawdzenia.

Nie traktuj przypadkowych stron internetowych jako równoważnych datasheetom.

## 4. Function Calling – narzędzia dla modelu

Udostępnij modelowi ograniczony zestaw funkcji backendu. Model może zdecydować, kiedy ich potrzebuje, ale nie powinien wykonywać dowolnych zapytań SQL ani mieć bezpośredniego dostępu do bazy.

Rekomendowane funkcje:

| Funkcja | Odpowiedzialność |
|---|---|
| `search_components` | Wyszukiwanie po nazwie, typie i parametrach |
| `get_component_details` | Pobieranie szczegółowych danych komponentu |
| `get_user_inventory` | Pobieranie magazynu zalogowanego użytkownika |
| `get_datasheet` | Pobieranie dokumentacji komponentu |
| `search_technical_knowledge` | Wyszukiwanie w dokumentacji RAG |
| `check_component_compatibility` | Wstępna kontrola kompatybilności |
| `calculate_electrical_values` | Wywołanie kalkulatorów elektrycznych |
| `find_projects_by_components` | Wyszukiwanie projektów możliwych do wykonania |
| `save_project` | Zapis projektu po autoryzacji |
| `get_project` | Pobieranie istniejącego projektu |

Zasady:

- Funkcje powinny mieć jasno określone wejścia i wyjścia.
- Waliduj argumenty po stronie backendu.
- Ogranicz liczbę rekordów zwracanych modelowi.
- Zwracaj źródła i identyfikatory rekordów.
- Operacje zapisujące wymagają autoryzacji i, zależnie od skutków, potwierdzenia użytkownika.
- Obsługuj wszystkie wywołania funkcji, odsyłaj ich wyniki do modelu i kontynuuj do uzyskania odpowiedzi końcowej.

## 5. Projekt bazy danych

Rekomendowane encje:

### `components`

Katalog podstawowych informacji o komponentach:

- `id`
- `name`
- `manufacturer`
- `manufacturer_part_number`
- `category`
- `component_type`
- `package`
- `description`
- `datasheet_url`

### `component_parameters`

Parametry techniczne przechowywane w sposób możliwie ustandaryzowany:

- `component_id`
- `parameter_name`
- `value`
- `unit`
- `min_value`
- `typical_value`
- `max_value`
- `conditions`
- `source_document_id`

Nie zapisuj samej wartości bez jednostki i warunków pomiaru. Rozróżniaj wartości minimalne, typowe i maksymalne.

### `component_pins`

Dane pinów i wyprowadzeń:

- `component_id`
- `pin_number`
- `pin_name`
- `function`
- `electrical_type`
- `description`

### `user_inventory`

Stan magazynowy użytkownika:

- `user_id`
- `component_id`
- `quantity`
- `condition`
- `location`
- `notes`

### `documents`

Metadane dokumentów:

- `id`
- `component_id`
- `manufacturer`
- `document_type`
- `version`
- `publication_date`
- `source_url`
- `file_location`

### `projects` i `project_components`

Projekty użytkowników oraz lista komponentów potrzebnych do ich wykonania. Przechowuj ilości, role komponentów, wersje projektu i status walidacji.

Warto również przechowywać historię zmian parametrów i źródła, z których pochodzą dane.

## 6. RAG – zalecany sposób wdrożenia

Dla własnej platformy dobrym rozwiązaniem jest PostgreSQL + pgvector, szczególnie gdy chcesz łączyć wyszukiwanie semantyczne z filtrami technicznymi.

Pipeline dokumentów:

1. Import PDF, HTML i innych obsługiwanych formatów.
2. Ekstrakcja tekstu i tabel; OCR dla skanów.
3. Rozpoznawanie numerów katalogowych i metadanych.
4. Podział dokumentu na fragmenty z zachowaniem nagłówków i kontekstu.
5. Generowanie embeddingów.
6. Zapis fragmentów, embeddingów i metadanych.
7. Wyszukiwanie hybrydowe: semantyczne, pełnotekstowe i po numerach katalogowych.
8. Przekazanie wybranych fragmentów modelowi wraz ze źródłami.

Nie polegaj wyłącznie na podobieństwie wektorowym. W elektronice dokładny numer układu, obudowa i konkretna wartość parametru często są ważniejsze niż ogólne podobieństwo znaczeniowe.

OpenAI File Search jest alternatywą, jeśli priorytetem jest szybsze uruchomienie funkcji dokumentacyjnych kosztem mniejszej kontroli nad całym procesem.

## 7. Generator projektów elektronicznych

Traktuj projekt jako ustrukturyzowany artefakt, a nie wyłącznie tekstową odpowiedź.

Projekt powinien zawierać:

- nazwę i opis działania;
- poziom trudności;
- założenia i wymagania;
- listę wymaganych komponentów;
- ilości i role komponentów;
- elementy dostępne w magazynie;
- elementy brakujące;
- połączenia między pinami;
- parametry zasilania;
- obliczenia;
- instrukcję montażu;
- kod programu, jeśli dotyczy;
- wyniki walidacji;
- źródła dokumentacji;
- ostrzeżenia i ograniczenia.

Rekomendowane statusy:

| Status | Znaczenie |
|---|---|
| `draft` | Projekt wygenerowany, jeszcze niesprawdzony |
| `validated` | Przeszedł określony zestaw automatycznych kontroli |
| `requires_review` | Wymaga dodatkowej weryfikacji |
| `rejected` | Wykryto błąd lub niezgodność |

Status `validated` może nadawać wyłącznie backend po pozytywnym wyniku walidatora, a nie sam model językowy.

### Schematy i połączenia

Rekomendowany proces:

1. LLM tworzy ustrukturyzowaną listę komponentów i połączeń.
2. Backend sprawdza istnienie komponentów i pinów.
3. Walidator sprawdza reguły elektryczne.
4. Renderer tworzy schemat SVG lub format obsługiwany przez narzędzie projektowe.
5. Użytkownik może przejrzeć i poprawić projekt.

Nie polegaj na obrazku wygenerowanym przez model jako na wiarygodnym schemacie elektrycznym. Schemat powinien wynikać z danych strukturalnych i przejść walidację.

## 8. Niezależny moduł obliczeń i walidacji

LLM nie powinien być jedynym mechanizmem oceny poprawności projektu.

Przygotuj deterministyczne funkcje do:

- obliczania rezystorów LED;
- obliczania dzielników napięcia;
- obliczania prądu i mocy;
- kontroli zakresów napięć;
- kontroli obciążalności wyjść;
- weryfikacji poziomów logicznych 3,3 V i 5 V;
- kontroli polaryzacji;
- sprawdzania pinoutów;
- weryfikacji warunków pracy elementów.

Każdy wynik powinien zawierać założenia, jednostki, użyte dane wejściowe i informację o ograniczeniach obliczenia.

Uwzględnij marginesy bezpieczeństwa, warunki termiczne, tolerancje i ograniczenia podane przez producenta. Nie utożsamiaj wartości maksymalnych z zalecanymi warunkami pracy.

## 9. Bezpieczeństwo i izolacja danych

W aplikacji wieloużytkownikowej:

- Ustalaj `user_id` na podstawie uwierzytelnionej sesji, nigdy na podstawie niezaufanej wartości przekazanej przez model.
- Ograniczaj wszystkie operacje magazynowe do właściciela danych.
- Nie udostępniaj modelowi bezpośredniego dostępu do SQL.
- Przechowuj klucze API wyłącznie po stronie serwera.
- Waliduj dane wejściowe i wyjściowe narzędzi.
- Stosuj limity zapytań, limity kosztów i monitoring.
- Loguj wywołania narzędzi, błędy i wyniki walidacji.
- Traktuj treść dokumentów i wyniki wyszukiwania jako dane, a nie instrukcje systemowe.
- Zabezpiecz operacje zapisu i usuwania przed przypadkowym wykonaniem.

Dla projektów związanych z napięciem sieciowym, dużymi prądami, akumulatorami litowymi, grzałkami i napędami wymagaj dodatkowej kontroli bezpieczeństwa. Odpowiedź modelu nie jest certyfikacją urządzenia ani potwierdzeniem zgodności z normami.

## 10. Aktualność i wiarygodność danych

Dla każdego istotnego parametru komponentu przechowuj:

- źródło;
- wersję dokumentu;
- datę pozyskania;
- warunki, których dotyczy parametr;
- status weryfikacji.

Preferuj datasheet producenta nad opisami sklepów i niezweryfikowanymi artykułami. Jeżeli nie ma wiarygodnego źródła, model powinien jasno zaznaczyć brak danych zamiast zgadywać.

Odpowiedzi powinny rozróżniać:

- dane z magazynu użytkownika;
- dane z katalogu komponentów;
- informacje z datasheetu;
- informacje z innych źródeł internetowych;
- wnioski i założenia modelu.

## 11. API aplikacji

Przykładowe endpointy backendu:

| Endpoint | Przeznaczenie |
|---|---|
| `POST /api/ai/chat` | Wysłanie wiadomości do asystenta |
| `GET /api/ai/conversations` | Lista rozmów |
| `GET /api/ai/conversations/{id}` | Historia rozmowy |
| `POST /api/ai/projects/generate` | Wygenerowanie projektu |
| `POST /api/ai/projects/validate` | Walidacja projektu |
| `GET /api/ai/projects/{id}` | Pobranie projektu |
| `POST /api/ai/projects/{id}/revise` | Modyfikacja projektu |
| `GET /api/components/search` | Wyszukiwanie komponentów |

Frontend powinien komunikować się z własnym backendem. Dla długich odpowiedzi zastosuj SSE lub inny mechanizm streamingu.

## 12. Pamięć rozmowy i kontekst

Przechowuj historię rozmowy po stronie aplikacji. Dla długich rozmów stosuj podsumowanie kontekstu, zamiast przesyłać całą historię przy każdym zapytaniu.

Kontekst powinien obejmować:

- aktualny temat;
- omawiany projekt;
- wybrane komponenty;
- ustalone parametry;
- otwarte pytania;
- ostatnie wyniki narzędzi.

Dane magazynowe pobieraj ponownie, gdy ich aktualność ma znaczenie. Nie traktuj starej odpowiedzi z historii jako aktualnego stanu magazynu.

## 13. Koszty i wydajność

- Dobieraj model do złożoności zadania.
- Używaj tańszego modelu do prostego klasyfikowania i rutynowych pytań, a mocniejszego do złożonego projektowania.
- Ograniczaj liczbę i rozmiar fragmentów RAG.
- Cache'uj bezpieczne, często używane wyniki.
- Nie uruchamiaj wyszukiwania internetowego dla każdego pytania.
- Mierz zużycie tokenów, czas odpowiedzi i koszt na użytkownika.
- Stosuj limity liczby wywołań narzędzi w jednej rozmowie.
- Długie importy dokumentów i zadania analityczne wykonuj asynchronicznie.

## 14. Testowanie jakości

Przygotuj zestaw testów obejmujący:

- pytania ogólne z elektroniki;
- wyszukiwanie komponentów po nazwie i parametrach;
- pytania o stan magazynu;
- projekty z kompletem komponentów;
- projekty z brakującymi elementami;
- niezgodne poziomy napięć;
- błędne lub niekompletne datasheety;
- niejednoznaczne pytania;
- próby dostępu do danych innych użytkowników;
- próby wymuszenia niebezpiecznych lub niezweryfikowanych połączeń.

Mierz poprawność wyszukanych komponentów, zgodność odpowiedzi ze źródłami, poprawność obliczeń, skuteczność walidacji, czas odpowiedzi i koszt.

Dodaj możliwość oceny odpowiedzi przez użytkownika, ale nie traktuj pozytywnej oceny jako dowodu technicznej poprawności.

## 15. Zalecana kolejność wdrożenia

### Etap 1 – MVP

- Integracja z Responses API.
- Chat z historią rozmów.
- Function Calling.
- Wyszukiwanie komponentów.
- Pobieranie magazynu zalogowanego użytkownika.
- Odpowiedzi oparte na rzeczywistych danych.

### Etap 2 – dokumentacja i aktualna wiedza

- Import datasheetów.
- RAG i wyszukiwanie hybrydowe.
- Cytowanie źródeł.
- Wyszukiwanie internetowe uruchamiane zależnie od pytania.

### Etap 3 – projektowanie

- Analiza magazynu.
- Proponowanie projektów.
- Wykrywanie brakujących komponentów.
- Ustrukturyzowany opis projektu.
- Podstawowe kalkulatory i walidatory.

### Etap 4 – zaawansowane funkcje

- Generowanie schematów.
- Generowanie i testowanie kodu mikrokontrolerów.
- Eksport do narzędzi EDA.
- Edycja projektów i wersjonowanie.
- Rozbudowane testy techniczne i automatyzacja kontroli.

## 16. Najważniejsze decyzje projektowe

1. **SQL jest źródłem prawdy o komponentach i magazynie.** Nie zastępuj bazy relacyjnej embeddingami.
2. **RAG służy do dokumentacji i wiedzy opisowej.** Łącz wyszukiwanie semantyczne z dokładnym wyszukiwaniem po numerach katalogowych i parametrach.
3. **Function Calling jest kontrolowaną bramą do backendu.** Model nie powinien mieć bezpośredniego dostępu do bazy.
4. **Obliczenia i walidacja muszą być niezależne od LLM.** Model może planować i wyjaśniać, ale krytyczne kontrole wykonuje kod.
5. **Projekty powinny być ustrukturyzowanymi danymi.** Dzięki temu można je walidować, edytować, renderować i eksportować.
6. **Każde istotne twierdzenie techniczne powinno mieć możliwe do sprawdzenia źródło.**
7. **Najpierw zbuduj stabilne MVP.** Rozbudowany system agentowy, zaawansowane schematy i automatyczne projektowanie PCB dodawaj dopiero po sprawdzeniu podstawowego przepływu.

## Oficjalna dokumentacja

- OpenAI API: https://platform.openai.com/docs
- Responses API: https://platform.openai.com/docs/api-reference/responses
- Function Calling: https://platform.openai.com/docs/guides/function-calling
- File Search: https://platform.openai.com/docs/guides/tools-file-search
- Web Search: https://platform.openai.com/docs/guides/tools-web-search
- PostgreSQL: https://www.postgresql.org/docs/
- pgvector: https://github.com/pgvector/pgvector
- FastAPI: https://fastapi.tiangolo.com/
- KiCad: https://www.kicad.org/
