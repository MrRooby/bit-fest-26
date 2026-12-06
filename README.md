<div align="center">

<img src="docs/media/hardaware-banner.svg" alt="HardAware: drugie życie elektroniki" width="100%">

<br><br>

<a href="https://github.com/MrRooby/bit-fest-26">
  <img src="docs/media/repo-cta.svg" alt="Odwiedź repozytorium: https://github.com/MrRooby/bit-fest-26" width="100%">
</a>

<br>

<img src="docs/media/ducks/duck-walk.gif" alt="Tuptająca AI Kaczka" height="110">

### Elektrośmieci to nie śmieci, to magazyn części.

**HardAware** rozpoznaje płytki i urządzenia ze zdjęcia, mówi, co jest w środku i ile to jest warte,<br>
a potem łączy Cię z ludźmi, którzy oddadzą, sprzedadzą albo wymienią brakującą część.

<br>

![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-58-000020?style=for-the-badge&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-11.4-003545?style=for-the-badge&logo=mariadb&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-offline-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![AI](https://img.shields.io/badge/AI-VLM_+_LLM-FF963F?style=for-the-badge&logo=openai&logoColor=white)

**[🌐 Demo na żywo (GitHub Pages)](https://mrrooby.github.io/bit-fest-26/)** ([Demo PC](https://mrrooby.github.io/bit-fest-26/pc/) · [Demo Mobile](https://mrrooby.github.io/bit-fest-26/mobile/)) · **[📱 Pobierz Android APK](https://github.com/MrRooby/bit-fest-26/releases/latest)**

**[Funkcjonalności](#-funkcjonalności)** · **[Galeria ekranów](#-galeria-ekranów)** · **[AI Kaczka](#-naczelny-złomiarz-animowana-ai-kaczka)** · **[Architektura](#-architektura-i-stos-technologiczny)** · **[Uruchomienie](#-szybki-start)**

<sub>Projekt powstał na hackathon <b>bit-fest 2026</b>. Klimat: post-apo śmieciarstwo.</sub>

</div>

<br>

<p align="center">
  <img src="docs/media/screens/pc-home.jpg" alt="Kokpit PC" width="72%">
  &nbsp;
  <img src="docs/media/screens/m-home.jpg" alt="Ekran startowy na telefonie" width="22%">
</p>

---

## 💡 O projekcie

Co roku wyrzucamy dziesiątki milionów ton elektroniki, a w środku zepsutego routera, pada czy laptopa
siedzą sprawne mikrokontrolery, pamięci, przetwornice i wentylatory. Brakuje tylko trzech rzeczy:

| Problem | Co robi HardAware |
|---|---|
| **Nie wiem, co mam w ręku** | Skaner AI rozpoznaje części na zdjęciu płytki albo całe urządzenie i zestawia je z katalogiem. |
| **Nie wiem, co z tego zrobić** | Crafting dopasowuje instrukcje DIY do Twojego zapasu: widzisz, co zbudujesz od razu, a czego brakuje. |
| **Nie wiem, komu to oddać / od kogo wziąć** | Market z mapą łączy ludzi z okolicy, a cenę ustala wolny rynek (mediana prawdziwych sprzedaży). |

Jedna baza kodu działa na **telefonie (Android)** i jako **pełny kokpit w przeglądarce na PC**.
Każda społeczność może postawić własny serwer jednym `docker compose`.

---

## ✨ Funkcjonalności

<table>
<tr>
<td width="50%" valign="top">

**🔍 Skaner AI (VLM + LLM)**
<br>Zdjęcie płytki → lista części z ramkami, pewnością i wyceną. Tryb „całe urządzenie” zgaduje producenta i model.

**📚 Katalog urządzeń i komponentów**
<br>~19 tys. komponentów z otwartych źródeł, „co jest w środku”, dokumentacja producenta, rangi zaufania wpisów.

**📦 Inventory**
<br>Własny zapas części i urządzeń „do rozbiórki”, z ilością, usterkami i jednym kliknięciem „Wystaw”.

**🛠️ Crafting**
<br>Instrukcje DIY z postępem „mam / brakuje” liczonym z zapasu (także z części w urządzeniach).

</td>
<td width="50%" valign="top">

**🗺️ Market z mapą**
<br>Ogłoszenia *Sprzedam / Oddam / Szukam / Wymienię*, odległość od Ciebie, mapa ofert i rozmowy przy ogłoszeniu.

**📈 Wycena z wolnego rynku**
<br>Mediana z tygodnia, miesiąca i całości, podaż i popyt, historia sprzedaży. Oddania za darmo nie zaniżają ceny.

**💬 Forum, czat i ranking**
<br>Wątki z tagami, punkty i poziomy za aktywność, powiadomienia, publiczne profile.

**🦆 Naczelny Złomiarz**
<br>Asystent AI z wiedzą z bazy: podpowie, co odzyskać, jak bezpiecznie rozebrać sprzęt i do czego użyć części.

</td>
</tr>
</table>

---

## 🖼️ Galeria ekranów

> Wszystkie zrzuty pochodzą z działającej aplikacji (backend FastAPI + Expo Web) na danych startowych.
> Widok PC: 1440×900, widok telefonu: 390×844. Motyw: **Nostromo**.

### 1. Skaner AI: od zdjęcia do listy części

<table>
<tr>
<td width="60%"><img src="docs/media/screens/pc-scanner.jpg" alt="Skaner AI z ramkami wykrytych części"></td>
<td width="40%" valign="top">

Wrzucasz zdjęcie, model wizyjny zaznacza na nim wykryte elementy, a LLM porządkuje wynik i łączy go z katalogiem.

- 🎯 **Ramki na zdjęciu** z numerami odpowiadającymi liście części
- 📊 **Pewność rozpoznania** i kategoria każdej części
- 💰 **Szacowana wartość** z medianą rynkową, gdy jest historia sprzedaży
- 🏷️ **„Wystaw”** od razu tworzy ogłoszenie z wykrytego zestawu
- 🦆 **„Zapytaj AI Kaczkę”** przekazuje wynik do asystenta

</td>
</tr>
</table>

<p align="center"><img src="docs/media/screens/pc-scanner-result.jpg" alt="Podsumowanie wyniku skanowania" width="80%"></p>

### 2. Katalog: urządzenia, komponenty i wycena

<table>
<tr>
<td width="60%"><img src="docs/media/screens/pc-catalog.jpg" alt="Katalog urządzeń w kafelkach"></td>
<td width="40%" valign="top">

- 🗂️ **Urządzenia i komponenty** w kafelkach albo na liście, z filtrami kategorii
- ✅ **Rangi zaufania** wpisów (głosy „Potwierdzam”)
- 💸 **Cena z rynku** obok każdego urządzenia
- ✍️ Użytkownicy sami dodają i poprawiają wpisy

</td>
</tr>
<tr>
<td width="60%"><img src="docs/media/screens/pc-device.jpg" alt="Szczegóły urządzenia Korg monotron"></td>
<td width="40%" valign="top">

**Karta urządzenia**

- 🔩 **Co jest w środku:** typy części i sztuki do odzysku
- 📄 **Dokumentacja producenta** jednym kliknięciem
- 📍 **Dostępność w okolicy** z wyborem promienia
- 📈 **Cena:** mediana z 7 / 30 / 90 dni, roku i całości

</td>
</tr>
</table>

<p align="center">
  <img src="docs/media/screens/pc-component.jpg" alt="Karta komponentu RP2040 z medianą ceny" width="62%">
  &nbsp;
  <img src="docs/media/screens/m-catalog.jpg" alt="Katalog na telefonie" width="17%">
  <img src="docs/media/screens/m-device.jpg" alt="Urządzenie na telefonie" width="17%">
</p>

### 3. Inventory i Crafting: z szuflady do gotowego projektu

<table>
<tr>
<td width="50%"><img src="docs/media/screens/pc-inventory.jpg" alt="Inventory: własny zapas części"></td>
<td width="50%"><img src="docs/media/screens/pc-crafting.jpg" alt="Crafting: instrukcje dopasowane do zapasu"></td>
</tr>
<tr>
<td valign="top">

**Inventory**

- 📦 Pozycje, sztuki, urządzenia do rozbiórki i instrukcje „od ręki” w jednym rzucie oka
- 🔎 Wyszukiwarka i filtry kategorii
- 🏷️ „Wystaw” prosto z zapasu na Market

</td>
<td valign="top">

**Crafting**

- 🧩 „Najbliżej zrobienia”: projekt, do którego brakuje najmniej
- ✅ / ❌ Każda część oznaczona jako **masz** albo **brakuje**
- 👥 **Kto ma brakujące:** lista osób z potrzebną częścią w zapasie

</td>
</tr>
</table>

<p align="center">
  <img src="docs/media/screens/pc-instruction.jpg" alt="Instrukcja Makropad USB na RP2040" width="52%">
  &nbsp;
  <img src="docs/media/screens/m-inventory.jpg" alt="Inventory na telefonie" width="14%">
  <img src="docs/media/screens/m-crafting.jpg" alt="Crafting na telefonie" width="14%">
  <img src="docs/media/screens/m-instruction.jpg" alt="Instrukcja na telefonie" width="14%">
</p>

### 4. Market: lista ofert i interaktywna mapa

<table>
<tr>
<td width="50%"><img src="docs/media/screens/pc-market.jpg" alt="Market: lista ogłoszeń"></td>
<td width="50%"><img src="docs/media/screens/pc-market-map.jpg" alt="Market: mapa ogłoszeń"></td>
</tr>
</table>

- 🏷️ Cztery typy ogłoszeń: **Sprzedam**, **Oddam**, **Szukam**, **Wymienię**, z kolorowymi etykietami
- 📍 Odległość od wybranego miasta i **mapa ofert** z pinezkami w kolorach typów
- 🤖 **Automatyczna wycena AI Kaczki** przy ogłoszeniach tworzonych ze skanu
- 💬 Rozmowa ze sprzedającym przy ogłoszeniu, oznaczanie jako sprzedane, usterki egzemplarza

<p align="center">
  <img src="docs/media/screens/pc-listing.jpg" alt="Szczegóły ogłoszenia" width="52%">
  &nbsp;
  <img src="docs/media/screens/m-market.jpg" alt="Market na telefonie" width="14%">
  <img src="docs/media/screens/m-market-map.jpg" alt="Mapa na telefonie" width="14%">
  <img src="docs/media/screens/m-listing.jpg" alt="Ogłoszenie na telefonie" width="14%">
</p>

### 5. AI Kaczka, Forum i rozmowy

<table>
<tr>
<td width="60%"><img src="docs/media/screens/pc-duck-chat.jpg" alt="Szuflada rozmowy z Naczelnym Złomiarzem"></td>
<td width="40%" valign="top">

Kliknięcie kaczki w panelu bocznym wysuwa szufladę z czatem. Na zrzucie prawdziwa odpowiedź na pytanie
o router TP-Link TL-WR841N:

- 🧠 Odpowiedzi oparte na **wiedzy z bazy** (części urządzeń, instrukcje)
- ⚠️ Ostrzeżenia BHP: kondensatory, ogniwa Li-Ion, zasilacze
- 💡 Gotowe podpowiedzi pytań jednym kliknięciem

</td>
</tr>
<tr>
<td width="60%"><img src="docs/media/screens/pc-forum.jpg" alt="Forum z tagami"></td>
<td width="40%" valign="top">

**Forum**

- 🏷️ Wątki z **tagami** (`#odzysk`, `#lutowanie`, `#diy`…)
- ↕️ Sortowanie: aktywne, najnowsze, najwięcej odpowiedzi, bez odpowiedzi
- ✍️ Odpowiedzi z poziomu wątku

</td>
</tr>
</table>

<p align="center">
  <img src="docs/media/screens/pc-thread.jpg" alt="Wątek na forum" width="62%">
  &nbsp;
  <img src="docs/media/screens/m-duck-chat.jpg" alt="Czat z AI Kaczką na telefonie" width="17%">
  <img src="docs/media/screens/m-forum.jpg" alt="Forum na telefonie" width="17%">
</p>

### 6. Profil, ranking i personalizacja

<table>
<tr>
<td width="33%"><img src="docs/media/screens/pc-profile.jpg" alt="Profil użytkownika"></td>
<td width="33%"><img src="docs/media/screens/pc-ranking.jpg" alt="Ranking użytkowników"></td>
<td width="33%"><img src="docs/media/screens/pc-settings.jpg" alt="Ustawienia: palety i serwer"></td>
</tr>
<tr>
<td valign="top">Punkty, poziom, miejsce w rankingu, ogłoszenia i instrukcje użytkownika.</td>
<td valign="top">Ranking społeczności: punkty za instrukcje, wpisy w katalogu, posty, ogłoszenia i transakcje.</td>
<td valign="top">Palety kolorów z własnymi poprawkami, wybór serwera społeczności, użytkownik i dane offline.</td>
</tr>
</table>

<p align="center">
  <img src="docs/media/screens/m-profile.jpg" alt="Profil na telefonie" width="25%">
  &nbsp;
  <img src="docs/media/screens/m-ranking.jpg" alt="Ranking na telefonie" width="25%">
  &nbsp;
  <img src="docs/media/screens/m-settings.jpg" alt="Ustawienia na telefonie" width="25%">
</p>

---

## 🦆 „Naczelny Złomiarz”: animowana AI Kaczka

<table>
<tr>
<td align="center" width="20%"><img src="docs/media/ducks/duck-walk.gif" height="150" alt="Kaczka tupta"><br><sub><b>Tuptanie</b><br>wieczna obchodówka złomowiska</sub></td>
<td align="center" width="20%"><img src="docs/media/ducks/duck-talk.gif" height="150" alt="Kaczka mówi"><br><sub><b>Gadanie</b><br>kłapie dziobem, gdy odpowiada</sub></td>
<td align="center" width="20%"><img src="docs/media/ducks/duck-agent.gif" height="150" alt="Agent Kaczka"><br><sub><b>Agent Kaczka</b><br>garnitur, gaśnica, zero paniki</sub></td>
<td align="center" width="20%"><img src="docs/media/ducks/duck-basket.gif" height="150" alt="Kaczka z koszykiem"><br><sub><b>Zakupy</b><br>koszyk pełen elektrośmieci</sub></td>
<td align="center" width="20%"><img src="docs/media/ducks/duck-coffee.gif" height="150" alt="Kaczka z kawą"><br><sub><b>Przerwa na kawę</b><br>…która zawsze kończy się poślizgiem</sub></td>
</tr>
</table>

Kaczka to nie maskotka na doczepkę, tylko pełnoprawny członek zespołu:

- 🧠 **Asystent elektronika.** Odpowiada na pytania o części, naprawy i odzysk, korzystając z wiedzy z bazy (LLM + wyszukiwanie w katalogu).
- 💰 **Wycena ogłoszeń.** Po skanie wylicza wartość wykrytego zestawu i podpisuje ogłoszenie „Automatyczna wycena AI Kaczki”.
- 🎭 **Scenki na PC.** W wersji desktopowej kaczka wychodzi z okienka i wchodzi w interakcję z ekranem: robi zakupy z koszykiem,
  rozlewa kawę na ogłoszenie i sprząta po sobie, a na Craftingu Agent Kaczka gasi pożar karty projektu.
  Każdy ekran ma własną playlistę kilkunastu aktów (lutowanie, oscyloskop, multimetr, radar…).

<table>
<tr>
<td width="50%" align="center"><img src="docs/media/ducks/duck-market-show.gif" alt="Scenka na Markecie: koszyk i kawa" width="100%"><br><sub><b>Market:</b> zakupy z koszykiem i katastrofa z kawą</sub></td>
<td width="50%" align="center"><img src="docs/media/ducks/duck-fire.gif" alt="Scenka na Craftingu: Agent Kaczka gasi pożar" width="100%"><br><sub><b>Crafting:</b> pożar na karcie projektu i Agent Kaczka z gaśnicą</sub></td>
</tr>
</table>

<sub>Nagrania z działającej aplikacji (Expo Web, 1440×900). Klatki kaczek pochodzą z <code>mobile/assets/duck*/</code>.</sub>

---

## 🏗️ Architektura i stos technologiczny

```mermaid
flowchart LR
    subgraph Klient["Aplikacja Expo (jedna baza kodu)"]
        PHONE["📱 Telefon<br/>Android"]
        WEB["🖥️ Przeglądarka<br/>kokpit PC ≥ 1024 px"]
        LOCAL[("SQLite<br/>paczki offline")]
    end
    PHONE & WEB <-->|REST + X-User| API["⚡ Backend<br/>FastAPI (async)"]
    PHONE -.-> LOCAL
    API <--> DB[("🐬 MariaDB")]
    API <--> VLM["👁️ VLM<br/>części na zdjęciach PCB"]
    API <--> LLM["🦆 LLM<br/>Naczelny Złomiarz"]
```

| Warstwa | Technologie |
|---|---|
| **Aplikacja** (`mobile/`) | Expo 58, React Native 0.88, React 19, TypeScript, Expo Router, TanStack Query, Reanimated, react-native-svg, expo-sqlite |
| **Widok PC** (`mobile/src/desk/`) | osobny układ od 1024 px: panel boczny, szuflada czatu, mapa kafelkowa, animowane scenki kaczki (React Native / Reanimated) |
| **Backend** (`backend/`) | Python 3.12, FastAPI, SQLAlchemy (async), Pydantic, uv, pytest na prawdziwej MariaDB |
| **Baza** (`db/`) | MariaDB 11.4, schemat w `db/schema.sql`, dane startowe w seedach |
| **AI** | dowolne API zgodne z OpenAI: chmura albo lokalna Ollama (np. `qwen3-vl`), opcjonalny RAG na embeddingach |
| **Dane** | Wikidata (CC0) i biblioteki KiCad (CC-BY-SA 4.0), zdjęcia z Wikimedia Commons z atrybucją |

<details>
<summary><b>Struktura repozytorium</b></summary>

| Katalog / plik | Zawartość |
|---|---|
| `backend/` | API FastAPI: moduły w `app/modules/`, rdzeń w `app/core/`, testy w `tests/` |
| `mobile/` | aplikacja Expo: ekrany w `src/app/`, widok PC w `src/desk/`, logika w `src/features/` |
| `db/` | schemat bazy i seedy z danymi startowymi |
| `docs/` | dokumentacja techniczna: `backend/`, `mobile/`, `vlm/`, `llm/`, `importer/`; media README w `docs/media/` |
| `gui/` | atrapa interfejsu PC w czystym HTML (wzór wyglądu widoku PC i statyczne demo PC) |
| `frontend/` | statyczne demo mobilne na GitHub Pages |
| `docs/pages/` | landing hub GitHub Pages (`index.html` łączący dema PC, Mobile i Kaczki) |
| `duck-model/`, `duck-demo/` | model 3D kaczki i demo jej animacji |
| `scripts/` | skrypty pomocnicze (zdjęcia komponentów, ilustracje) |
| `.github/workflows/` | CI/CD: deploy GitHub Pages oraz budowanie Android `.apk` Release |
| [PLAN.md](PLAN.md) · [API.md](API.md) · [DB.md](DB.md) · [GUI.md](GUI.md) | założenia, API, schemat bazy, ekrany |

</details>

---

## 🚀 Szybki start

Wymagania: Docker z Compose, Node.js 20+, opcjonalnie [uv](https://docs.astral.sh/uv/) do pracy nad backendem bez Dockera.

### 1. Serwer (backend + baza)

```bash
cp .env.example .env          # ustaw własne hasła
docker compose up -d --build  # MariaDB + backend na http://localhost:8000
```

Schemat bazy wgrywa się sam przy pierwszym starcie. Dane startowe wgrywa się ręcznie, w tej kolejności:

```bash
for f in seed.sql seed2.sql seed_users.sql seed_content.sql seed_photos.sql seed_listing_photos.sql; do
  docker compose exec -T db sh -c 'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' < "db/$f"
done
```

Zdjęcia i ilustracje komponentów (opcjonalnie): `seed_component_photos.sql`, `seed_device_illustrations.sql`,
a na końcu `seed_listing_illustrations.sql` (wgrywa się je tą samą komendą). Pełną bazę komponentów z importera
generuje się według [docs/importer/plan.md](docs/importer/plan.md).

Sprawdzenie: `curl http://localhost:8000/health` oraz `curl http://localhost:8000/api/server`.

### 2. Aplikacja

> **Chcesz tylko poklikać bez stawiania serwera?** Sprawdź statyczne demo na żywo na **[GitHub Pages](https://mrrooby.github.io/bit-fest-26/)** ([Demo PC](https://mrrooby.github.io/bit-fest-26/pc/) · [Demo Mobile](https://mrrooby.github.io/bit-fest-26/mobile/)) albo pobierz gotową paczkę **[Android APK z Releases](https://github.com/MrRooby/bit-fest-26/releases/latest)**.

```bash
cd mobile
npm install
EXPO_PUBLIC_DEFAULT_SERVER=http://localhost:8000 npx expo start --web   # http://localhost:8081, szerokie okno = widok PC
EXPO_PUBLIC_SERVER_URL=http://192.168.1.10:8000 npx expo run:android   # telefon z Androidem (build deweloperski)
```

Użytkownika wybiera się na ekranie startowym; seedy zakładają konta testowe, np. `harry`, `mrrooby`, `salaan`.

### 3. AI (opcjonalnie)

Moduły AI są domyślnie wyłączone. Włącza się je w `.env`:

| Zmienna | Znaczenie |
|---|---|
| `IDENTIFICATION_ENABLED=true` | rozpoznawanie komponentów na zdjęciach (VLM) |
| `VLM_BASE_URL`, `VLM_MODEL`, `VLM_API_KEY` | dowolne API zgodne z OpenAI, domyślnie lokalna Ollama |
| `ASSISTANT_ENABLED=true` | asystent czatu (AI Kaczka) |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | model asystenta |
| `RAG_ENABLED=true` | wyszukiwanie semantyczne w wiedzy z bazy (embeddingi) |

Lokalny model przez Ollamę: `docker compose --profile ai-local up -d`. Szczegóły: [docs/vlm/](docs/vlm/) i [docs/llm/](docs/llm/).

<details>
<summary><b>Praca nad kodem: testy, typy, lint</b></summary>

```bash
# backend
cd backend
uv sync
DATABASE_URL='mysql://elektro:<hasło>@127.0.0.1:3306/elektro' uv run uvicorn app.main:app --reload
TEST_MARIADB_URL='mysql://root:<hasło>@127.0.0.1:3306' uv run pytest

# aplikacja
cd mobile
npm test             # Jest
npm run typecheck    # TypeScript
npm run lint         # ESLint
```

Przewodnik po backendzie: [docs/backend/](docs/backend/README.md). Plan frontendu: [docs/mobile/](docs/mobile/).
Zasady zespołu (branche, commity, agenci AI): [CLAUDE.md](CLAUDE.md).

</details>

---

## 🎁 Dodatkowe atuty

<table>
<tr>
<td width="50%" valign="top">

**📴 Tryb offline i paczki danych**
<br>Bazę komponentów, urządzeń i instrukcje (pojedynczo albo paczkami) można pobrać na telefon i przeglądać bez internetu.

**🌍 Trzy języki**
<br>Polski, English i **Ślōnski** do wyboru w ustawieniach.

**🏠 Self-hosting**
<br>Własny serwer dla koła naukowego, hackerspace’u czy miasta: jeden `docker compose`, przełączanie serwera w aplikacji.

</td>
<td width="50%" valign="top">

**🎨 Palety motywów**
<br>Gotowe zestawy (Nostromo, Halloween Glow…) i ręczne poprawki każdego koloru, z wklejaniem palety jako listy HEX.

**🏆 Punkty, poziomy i rangi zaufania**
<br>Punkty za instrukcje, wpisy w katalogu, posty, ogłoszenia i transakcje. Wpisy zyskują rangę dzięki głosom „Potwierdzam”.

**⚖️ Uczciwe dane**
<br>Tylko źródła z licencją pozwalającą na redystrybucję, z zapisanym źródłem każdego rekordu.

</td>
</tr>
</table>

---

## 📜 Dane i licencje

- Baza komponentów pochodzi tylko ze źródeł pozwalających na redystrybucję: Wikidata (CC0)
  i biblioteki KiCad (CC-BY-SA 4.0), dlatego jest udostępniana na **CC-BY-SA 4.0**.
  Każdy rekord ma zapisane źródło (`source`, `source_url`).
- Zdjęcia urządzeń z seedów pochodzą z Wikimedia Commons; autor i licencja są zapisane przy każdym zdjęciu
  i wyświetlane w aplikacji.
- Linki do dokumentacji producentów tylko się otwiera, bez kopiowania plików.

<div align="center">
<br>
<img src="docs/media/ducks/duck-talk.gif" height="90" alt="Kwa!">
<br>
<sub><b>Kwa!</b> Rozbierz. Odzyskaj. Zbuduj.</sub>
</div>
