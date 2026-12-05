# Elektroświadomość

## Pomysły

- **Post-apo śmieciarstwo**: klimat i motyw przewodni projektu
- **Market elektrośmieci**: kupno i wymiana elektrośmieci do własnego wykorzystania
- **Baza komponentów**: wpisujemy model urządzenia i co w nim nie działa
- **Mapa oddających**: mapa ludzi, którzy mają coś do oddania/czegoś szukają
- **Dokumentacja komponentów**
- **Automatyczna wycena**
- **Asystent AI (opcjonalny)** *: pomaga zidentyfikować urządzenie i wartościowe komponenty w nim
- **Społeczność** *
  - ktoś wrzuca, że coś zrobił i z czego, i dzieli się instrukcją
  - forum społeczności

## Tryb offline (opcjonalny)

- Aplikacja domyślnie działa online.
- Użytkownik może opcjonalnie pobrać dane lokalnie, żeby korzystać z nich bez internetu:
  - instrukcje do craftowania (pojedynczo albo całe paczki)
  - całą bazę komponentów
- Serwer można postawić samemu (self-hosting), np. dla lokalnej społeczności.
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

Dane przechowywane w bazie:

| Dane | Opis |
|---|---|
| `users` | użytkownicy |
| `components` | komponenty (z linkiem do dokumentacji, patrz niżej) |
| `devices` | urządzenia |
| `instructions` | instrukcje do craftowania |
| `mapa` | dane do mapy ludzi, którzy mają coś do oddania lub czegoś szukają |

### Treści od użytkowników

- Użytkownicy sami dodają brakujące dane: komponenty, urządzenia, dokumentację itp.

### Źródła dokumentacji

- Priorytet: dokumentacja udostępniona przez producenta (np. producenci starego sprzętu muzycznego publikują ją sami).
- AllDatasheet jako zapasowe źródło, gdy producent nic nie udostępnia.
- AllDatasheet nie ma API i blokuje automatyczne pobieranie, więc jego linki tylko się otwiera (podgląd w aplikacji), bez pobierania PDF-ów.

### Asystent AI (opcjonalny)

- Pomaga zidentyfikować urządzenie i obecne w nim wartościowe komponenty.
- Opcjonalny: aplikacja działa bez niego.

### VLM

- Model wizyjno-językowy do rozpoznawania komponentów na zdjęciach płytek PCB.
- Wywoływany przez backend, nie bezpośrednio przez aplikację.

### Self-hosting

- Backend, MariaDB i pliki uruchamiane razem przez Docker Compose.
- Aplikacja pozwala wpisać adres własnego serwera.
- Pobrane paczki danych: baza komponentów i instrukcje jako pliki z wersją, do aktualizacji przyrostowych.

## Otwarte pytania

- Jak trzymać pobrane dane na telefonie (np. SQLite)?
- Asystent AI a VLM: czy asystent korzysta z VLM (zdjęcie urządzenia/płytki), czy to osobne modele?
- VLM: który model i gdzie działa (na serwerze, zewnętrzne API)? Czy działa też przy self-hostingu?
- Jakie tabele potrzebują market, forum, asystent AI i wycena? Na schemacie ich nie ma.
