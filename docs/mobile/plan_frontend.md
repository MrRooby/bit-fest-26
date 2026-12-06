# Plan frontendu: aplikacja Bimity (Expo, Android + www)

Nazwa aplikacji: **Bimity** (`app.json`: `name` „Bimity”, `slug` `bimity`, pakiet Androida `com.bimity.app`; tytuł strony www i ekran powitalny).

Branch: `FARTEK-GUI-MOBILE`. Docelowe urządzenie testowe: **Samsung Galaxy S21 FE** (1080×2340, ok. 412×915 dp, Android 14+).

## Kontekst

- Projekt ekranów z Canvy: `docs/mobile/projekt/projekt_canva.html` (prototyp HTML „Nostromo”) i zrzuty ekranów w `docs/mobile/projekt/*.png`. To jest wzorzec wyglądu 1:1.
- Wersja webowa Konrada (`frontend/`, czysty JS) ma tryb „Telefon” (kopia Canvy) i „Komputer” (kokpit) oraz skaner z kaczką i workiem.
- Szkielet Expo z modułem aparatu i identyfikacji jest na branchu `kamil_ai` w `mobile/` (Expo SDK 58, RN 0.88, `expo-image-picker`, `expo-sqlite`, testy Jest).
- Backend: `docs/backend/`, ekrany: `GUI.md`.

## Decyzje (ustalone)

1. **Jedna aplikacja Expo na Androida i www** (react-native-web). Ekrany, logika, klient API, motywy i kaczka są wspólne. Osobne implementacje tylko tam, gdzie platformy się różnią (pliki `*.web.tsx`). Widok „Komputer” z `frontend/` przechodzi do Expo jako szeroki układ (>= 1024 px). `frontend/` nie jest już rozwijany i służy tylko jako wzorzec.
2. **Szkielet:** z `kamil_ai` bierzemy tylko folder `mobile/` (`git checkout origin/kamil_ai -- mobile/`).
3. **Kaczka:** w miejscu kafelka „AI Kaczka” z projektu (emoji) animowana kaczka ze sprite'ów wersji webowej (`frontend/assets/duck/*.png`).
4. **Z wersji webowej bierzemy:** czat z AI Kaczką, ekran Home i powiadomienia, motywy kolorów, skaner z kaczką i workiem.
5. **Z projektu dodatkowo:** język ślōnski, tryb offline w Ustawieniach (z ekranem „Pobrane dane”), powiadomienia z backendu.
6. **Czaty:** lista jak w projekcie (Społeczność → Czat), tylko rozmowy z backendu (`/api/messages`): osoba + ogłoszenie, którego dotyczy rozmowa. AI Kaczki nie ma na liście czatów; czat z nią otwiera się z kafelka na Home.

## Stos

| Co | Wybór | Uwagi |
|---|---|---|
| Framework | Expo SDK 58 z `mobile/` | dev build (nie Expo Go), bo są moduły natywne |
| Nawigacja | Expo Router (`mobile/src/app/`) | zakładki: Katalog, Zapas, Market, Społeczność, Profil; Home pod ikoną domku |
| Dane z API | własny klient `fetch` + TanStack Query | cache, odświeżanie, polling czatu co kilka sekund |
| Pamięć lokalna | `expo-sqlite` (już w szkielecie) | paczki do pracy lokalnej, historia skanów; na www tylko online |
| Ustawienia | `@react-native-async-storage/async-storage` (już w szkielecie) | serwer, nick, motyw, język, tryb offline |
| Animacje | `react-native-reanimated` | kaczka, skaner, worek |
| Ikony | `lucide-react-native` | te same ikony co w projekcie |
| Font | Space Mono przez `expo-font` | jak w projekcie |
| Mapa | Leaflet + OpenStreetMap: na Androidzie w `react-native-webview`, na www bezpośrednio | jeden kod mapy, bez klucza Google Maps |
| Aparat | moduł Kamila `mobile/src/modules/camera` (`expo-image-picker`) | na www wybór pliku |

Biblioteki dodawać tylko przez `npx expo install` (zasady w `mobile/AGENTS.md`).

## Struktura `mobile/src/`

```text
app/                      # ekrany (Expo Router)
  _layout.tsx             # motyw, język, klient zapytań, font
  (tabs)/_layout.tsx      # dolna nawigacja jak w projekcie
  (tabs)/catalog|stock|market|community|profile
  home.tsx, notifications.tsx, settings.tsx, start.tsx (wybór serwera i nicka)
  component/[id].tsx, device/[id].tsx, listing/[id].tsx, instruction/[id].tsx,
  thread/[id].tsx, person/[username].tsx, chat/[listingId].tsx, duck-chat.tsx, scanner.tsx
components/               # Card, Chip, Tag, TrustBadge, Notice, Field, Header, Toast
duck/                     # DuckSprite (pozy), DuckTile, DuckChatter, ScannerScene, Sack
theme/                    # tokeny kolorów i motywy (z CSS projektu)
i18n/                     # pl.ts, szl.ts (słownik `szlWords` z projektu)
api/                      # klient, typy odpowiedzi, hooki zapytań per moduł backendu
offline/                  # paczki sync w SQLite, przełącznik trybu offline
modules/camera, modules/identification   # z kamil_ai, bez zmian
```

## Motywy

Tokeny z `:root` projektu: `bg #13151c`, `panel #20232e`, `panel2 #292d3b`, `line #554b4b`, `text #e2d2b9`, `muted #c2b6a5`, `accent #ff963f`, `green #9dc875`, `red #f18373`, bez zaokrągleń. Motywy jak w wersji webowej: domyślny ciemny, phosphor, mocha, macchiato, frappe, latte (wartości z CSS `frontend/index.html` i projektu). Wybór w Ustawieniach → „Paleta kolorów”.

## Ekrany (projekt → backend)

| Ekran | Wzorzec | Endpointy |
|---|---|---|
| Start: serwer i nick | projekt `start()`, GUI.md 1–2 | `GET /api/server`, `GET/POST /api/users` |
| Home | `home.png` | wyszukiwarka → Katalog; kafelek AI Kaczka → czat; „Zrób zdjęcie” → skaner |
| Katalog (komponenty, urządzenia, instrukcje) | `catalog.png` | `/api/components`, `/api/devices`, `/api/instructions`, kategorie |
| Szczegóły komponentu / urządzenia, „Kto ma” | projekt `detail()`, `whoHas()` | `/api/components/{id}`, `/api/devices/{id}`, `/api/prices/...`, `/api/images` |
| Dodawanie i edycja (komponent, urządzenie, instrukcja, ogłoszenie) | projekt `formPage()` | `POST/PATCH` z `docs/backend/endpoints.md` |
| Zapas, Co mogę zrobić, pozycja i usterki | `stock.png` | `/api/inventory`, `/buildable`, `/missing`, `/api/faults` |
| Market: lista, mapa, filtry, szczegóły, sprzedaż/oddanie | `market.png` | `/api/listings`, `/api/listings/{id}/sold`, `/api/votes` |
| Społeczność: Czat (rozmowy z ogłoszeń) i Forum | `community.png`, `chats.png` | `/api/messages`, `/api/listings/{id}/messages`, `/api/forum/*` |
| Czat z AI Kaczką (z kafelka na Home) | wersja webowa `duckConversationPage` | `/api/assistant/status`, `/api/assistant/ask` (router jest na `kamil_ai`) |
| Skaner z kaczką i workiem | wersja webowa, `duck-demo/SCREEN_PLAN.md` | `/api/identification/identify`, `/api/prices/...`, potem formularz ogłoszenia |
| Profil, profil innej osoby, ranking | `profile.png` | `/api/users/me`, `/api/users/me/points`, `/api/users/{nick}`, `/api/leaderboard` |
| Powiadomienia | `notifications.png` | nowy `GET /api/notifications` (niżej) |
| Ustawienia: paleta, język, tryb online/offline, zmień serwer, pobrane dane, zmień użytkownika | `settings.png` | `/api/sync/*` dla pobranych danych |

Przyciski wymagające serwera w trybie offline pokazują komunikat „POŁĄCZENIE WYMAGANE” jak w projekcie.

## Kaczka

Sprite'y `frontend/assets/duck/` (walk_0..3, push, idle_closed, talk_open, point_tl/tr/bl/br, gather) kopiujemy do `mobile/assets/duck/`.

- `DuckTile` na Home: kaczka chodzi w miejscu albo kłapie dziobem, zamiast emoji z projektu.
- `DuckChatter` w czacie: `talk_open` / `idle_closed` naprzemiennie, gdy przychodzi odpowiedź.
- `ScannerScene`: siedem aktów z `duck-demo/SCREEN_PLAN.md`, ale na prawdziwym wyniku VLM. Karty komponentów z cenami z median, worek, podsumowanie, przycisk „Utwórz ogłoszenie” (formularz z wypełnionymi danymi).

## Powiadomienia (zmiana backendu)

Nowy moduł backendu `notifications`: `GET /api/notifications?since=` liczony z istniejących tabel, bez nowej tabeli:

- nowe wiadomości w czacie (`messages`, nieprzeczytane),
- zmiana mediany ceny przedmiotu z mojego zapasu lub ogłoszeń (`price_stats.computed_at` po `since`),
- nowe ogłoszenie z przedmiotem, którego szukam (moje aktywne `seek`).

Aplikacja odpytuje przy otwarciu i co kilka minut, bez push.

## Etapy (każdy kończy się commitem i pushem)

1. `mobile/` z `kamil_ai`, Expo Router, motyw, font, i18n (pl/szl), dolna nawigacja, Start (serwer i nick). Uruchomienie na S21 FE i w przeglądarce.
2. Katalog i szczegóły, wyszukiwarka z Home.
3. Zapas, Co mogę zrobić, usterki.
4. Market: lista, filtry, szczegóły, dodawanie, sprzedaż/oddanie, mapa.
5. Społeczność: forum, czaty z ogłoszeń.
6. Kaczka: `DuckTile`, czat z AI Kaczką.
7. Skaner z kaczką i workiem.
8. Profil, ranking, Ustawienia, tryb offline i pobrane dane (SQLite).
9. Backend `notifications` + ekran Powiadomienia.
10. Szeroki układ (kokpit) dla www na wzór widoku Komputer z `frontend/`.

## Sprawdzanie

- `npx tsc --noEmit`, `npx expo lint`, `npm test` (testy Kamila muszą dalej przechodzić).
- Android: dev build `npx expo run:android` na S21 FE po USB (albo `eas build --profile development`), backend lokalnie z `docker compose up`, adres serwera w ekranie Start.
- www: `npx expo start --web`.
- Porównanie ekranów ze zrzutami w `docs/mobile/projekt/`.
