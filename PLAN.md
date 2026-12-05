# Elektroświadomość

## Pomysły

- **Post-apo śmieciarstwo**: klimat i motyw przewodni projektu
- **Market elektrośmieci**: kupno i wymiana elektrośmieci do własnego wykorzystania
- **Baza komponentów**: wpisujemy model urządzenia i co w nim nie działa
- **Mapa oddających**: mapa ludzi, którzy mają coś do oddania/czegoś szukają
- **Dokumentacja komponentów**
- **Automatyczna wycena**
- **Chatbot (agent AI)** *
- **Społeczność** *
  - ktoś wrzuca, że coś zrobił i z czego, i dzieli się instrukcją
  - forum społeczności

## Tryb offline (opcjonalny)

- Aplikacja domyślnie działa online.
- Użytkownik może opcjonalnie pobrać dane lokalnie, żeby korzystać z nich bez internetu:
  - instrukcje do craftowania (pojedynczo albo całe paczki)
  - całą bazę komponentów
- Serwer można postawić samemu (self-hosting), np. dla lokalnej społeczności.
- Forum, mapa, market i chatbot wymagają połączenia z serwerem.

### Wstępna architektura

- **Aplikacja (React):** dane pobierane z API serwera (baza danych serwera: MariaDB); aplikacja jako PWA (service worker), pobrane paczki trzymane w IndexedDB (np. `Dexie`). Gdy nie ma sieci, aplikacja korzysta z pobranych danych.
- **Paczki danych:** baza komponentów i instrukcje eksportowane jako pliki (JSON + obrazki w archiwum), z wersją do aktualizacji przyrostowych.
- **Serwer:** Docker Compose (API + MariaDB + pliki), który każdy może uruchomić u siebie; aplikacja pozwala wpisać adres własnego serwera.
