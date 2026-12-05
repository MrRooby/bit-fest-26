# Elektroświadomość

## Pomysły

- **Post-apo śmieciarstwo**: klimat i motyw przewodni projektu
- **Market elektrośmieci**: kupno i wymiana elektrośmieci do własnego wykorzystania
- **Baza komponentów**: wpisujemy model urządzenia i co w nim nie działa
- **Mapa oddających**: mapa ludzi, którzy mają coś do oddania/czegoś szukają
- **Własny zapas**: użytkownik dodaje swoje elektrośmieci i elementy do swojej listy
  - przegląda, co może z nich zrobić (dopasowanie do instrukcji)
  - jeśli czegoś brakuje, widzi ludzi, którzy mogą mieć potrzebne rzeczy
- **Dokumentacja komponentów**
- **Automatyczna wycena**: cenę ustala wolny rynek (podaż i popyt)
- **Asystent AI (opcjonalny)** *: pomaga zidentyfikować urządzenie i wartościowe komponenty w nim
- **Ranga użytkownika**: punkty i poziom za aktywność (instrukcje, dodane komponenty, posty, ogłoszenia, sprzedaż i kupno itp.)
- **Społeczność** *
  - ktoś wrzuca, że coś zrobił i z czego, i dzieli się instrukcją
  - forum społeczności

## Tryb offline (opcjonalny)

- Aplikacja domyślnie działa online.
- Użytkownik może opcjonalnie pobrać dane lokalnie, żeby korzystać z nich bez internetu:
  - instrukcje do craftowania (pojedynczo albo całe paczki)
  - całą bazę komponentów i urządzeń
- Każdy może łatwo postawić community serwer (self-hosting), np. dla lokalnej społeczności.
- Forum, mapa, market i asystent AI wymagają połączenia z serwerem.

## Architektura

```mermaid
flowchart LR
    APP["Aplikacja mobilna<br/>React Native"] <--> API["Backend<br/>FastAPI"]
    API <--> DB[("MariaDB")]
    API <--> VLM["VLM<br/>rozpoznawanie komponentów<br/>na płytkach PCB"]
```

### Aplikacja mobilna

- React Native, na telefon.
- Komunikuje się wyłącznie z backendem.
- Pobrane opcjonalnie dane (instrukcje, baza komponentów) trzymane lokalnie na telefonie.

### Backend

- Pośredniczy między aplikacją, bazą danych i VLM.
- FastAPI (Python).

### Baza danych: MariaDB

Schemat i wszystkie tabele: `DB.md`.

### Treści od użytkowników

- Użytkownicy sami dodają brakujące dane: komponenty, urządzenia, dokumentację itp.

### Źródła dokumentacji

- Priorytet: dokumentacja udostępniona przez producenta (np. producenci starego sprzętu muzycznego publikują ją sami).
- AllDatasheet jako zapasowe źródło, gdy producent nic nie udostępnia.
- AllDatasheet nie ma API i blokuje automatyczne pobieranie, więc jego linki tylko się otwiera (podgląd w aplikacji), bez pobierania PDF-ów.

### Import danych startowych

- Bazę komponentów zasila na start importer z otwartych źródeł; dalej dane dodają użytkownicy.
- Tylko źródła, których licencja pozwala na redystrybucję (paczki offline, serwery community): Wikidata (CC0) i biblioteki KiCad (CC-BY-SA 4.0). Baza komponentów jest przez to udostępniana na CC-BY-SA 4.0.
- Bez scrapowania serwisów bez otwartej licencji (AllDatasheet, sklepy, katalogi producentów) i bez API, których warunki zabraniają przechowywania danych. Linki do dokumentacji producenta są dozwolone.
- Bez iFixit (licencja NC).
- Wynik importu to plik seeda SQL. Zaimportowane rekordy startują z `trust_points` = 0 (ranga „Nowe”), jak ręczne seedy; opisy po angielsku.
- Każdy komponent ma zapisane źródło (`source`, `source_url`). Licencja wynika ze źródła, a pełne uznanie autorstwa jest w `ATTRIBUTION.md` dołączanym do paczek.
- Szczegóły: `docs/importer/plan.md`.

### Ranga użytkownika

- Użytkownik zbiera punkty za: pisanie instrukcji, dodawanie komponentów, urządzeń, dokumentacji, posty na forum, ogłoszenia, sprzedaż i kupno.
- Usunięcie treści nie odbiera punktów.
- Z punktów wynika poziom / ranga widoczna przy profilu.

### Wycena

- Cenę ustala wolny rynek: sprzedający sam wpisuje cenę w ogłoszeniu.
- Automatyczna wycena podpowiada cenę na podstawie podaży i popytu: im mniej osób coś ma i im więcej osób tego szuka, tym wyższa cena.
- Podaż: ile osób ma dany element (zapasy, ogłoszenia „oddam / sprzedam / wymienię”).
- Popyt: ile osób go szuka (ogłoszenia „szukam”).
- Ceny faktycznej sprzedaży są zapamiętywane: sprzedający oznacza ogłoszenie jako sprzedane i podaje cenę. Wycena opiera się głównie na nich.
- Dla komponentów i urządzeń liczona jest mediana cen sprzedaży: ogólna oraz z różnych okresów (tydzień, miesiąc), bo ceny się wahają. Mediany przeliczane są okresowo, żeby nie obciążać backendu.

### Własny zapas

- Każdy użytkownik ma swoją listę elektrośmieci i elementów.
- Aplikacja pokazuje instrukcje, które da się wykonać z tego, co użytkownik ma.
- Przy brakujących elementach pokazuje ludzi, którzy mogą je mieć.

### Asystent AI (opcjonalny)

- Pomaga zidentyfikować urządzenie i obecne w nim wartościowe komponenty.
- Opcjonalny: aplikacja działa bez niego.

### VLM

- Model wizyjno-językowy do rozpoznawania komponentów na zdjęciach płytek PCB.
- Wywoływany przez backend, nie bezpośrednio przez aplikację.

### Self-hosting

- Community serwer stawia się prosto: backend i MariaDB uruchamiane razem przez Docker Compose, bez migracji.
- Aplikacja pozwala wpisać adres wybranego serwera.
- Całą bazę komponentów i urządzeń (oraz instrukcje) można ściągnąć do pracy lokalnej jako paczki z wersją, do aktualizacji przyrostowych.
- Zdjęcia przechowywane w bazie danych.

## Otwarte pytania

- Jak trzymać pobrane dane na telefonie (np. SQLite)?
- Asystent AI a VLM: czy asystent korzysta z VLM (zdjęcie urządzenia/płytki), czy to osobne modele?
- VLM: który model i gdzie działa (na serwerze, zewnętrzne API)? Czy działa też przy self-hostingu?
- Własny zapas: skąd wiadomo, kto ma brakujący element (zapasy innych użytkowników, mapa, oba)? Czy zapasy są publiczne?
- Otwarte kwestie dotyczące bazy danych: `DB.md`, sekcje oznaczone [do decyzji] i „Czego schemat celowo nie obejmuje”.
