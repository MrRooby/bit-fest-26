# Ekrany aplikacji mobilnej (React Native)

Opis ekranów na podstawie `PLAN.md`, `DB.md` i `API.md`. Ekrany modułu AI są opisane szczegółowo w `ai_docks/etap_3_frontend_rn.md` (branch `kamil_ai`); tutaj tylko ich miejsce w aplikacji.

Miejsca oznaczone **[do decyzji]** wymagają ustalenia w zespole.

## Nawigacja

Dolny pasek z 5 zakładkami:

| Zakładka | Ekran startowy |
|---|---|
| Katalog | wyszukiwarka komponentów i urządzeń |
| Zapas | mój zapas |
| Market | lista ogłoszeń, przełącznik na mapę |
| Społeczność | instrukcje i forum |
| Profil | mój profil, ranking, pobrane dane, wybór serwera |

Asystent AI jest dostępny jako przycisk skanowania (np. w Katalogu i w Zapasie), a nie osobna zakładka, bo jest opcjonalny. Gdy serwer nie ma włączonego modułu AI, przycisk jest ukryty albo nieaktywny z komunikatem.

## Start

### 1. Wybór serwera

- Pole na adres serwera i przycisk „Połącz”.
- Po połączeniu pokazuje nazwę i wersję serwera (`GET /server`).
- Pokazywany przy pierwszym uruchomieniu; później zmiana serwera w Profilu.

### 2. Wybór użytkownika

- Na czas rozwoju bez logowania i haseł: wybór nicka z listy użytkowników serwera albo utworzenie nowego (nick, e-mail).
- Wybrany nick aplikacja wysyła w nagłówku `X-User` (patrz `API.md`).
- Przeglądanie działa bez wybranego użytkownika; dodawanie treści, zapasu, ogłoszeń, głosów i postów wymaga wybrania nicka.
- Logowanie dojdzie później.

## Katalog

### 3. Wyszukiwarka

- Pole wyszukiwania: oznaczenie (`part_number`), nazwa, producent, model, nazwa handlowa, kod EAN.
- Przełącznik: Komponenty / Urządzenia.
- Filtry: kategoria, minimalna ranga zaufania.
- Wynik: lista kart z nazwą, kategorią, miniaturą zdjęcia i rangą zaufania.
- Przyciski: „Dodaj komponent”, „Dodaj urządzenie”, skan AI.
- Offline: działa na pobranej bazie (ekran 21).

### 4. Szczegóły komponentu

- Oznaczenie, nazwa, producent, kategoria, opis.
- **Dokumentacja:** najpierw link producenta; AllDatasheet tylko jako zapas i tylko do podglądu w aplikacji (WebView), bez pobierania PDF.
- **Występuje w urządzeniach:** lista urządzeń, z których można go odzyskać.
- **Wycena:** mediana ceny z tygodnia, miesiąca i całości oraz podaż i popyt.
- **Kto ma:** osoby z tym komponentem w publicznym zapasie i aktywne ogłoszenia.
- **Instrukcje,** w których jest potrzebny.
- Zdjęcia z podpisem autora i licencji (wymagane dla zdjęć z wolnych licencji).
- Akcje: „Dodaj do zapasu”, „Wystaw ogłoszenie”, „Szukam” (ogłoszenie `seek`), „Potwierdzam” (głos zaufania, waga zależna od poziomu z limitem), „Edytuj”.

### 5. Szczegóły urządzenia

- Producent, model, kategoria, opis, nazwy handlowe, kody EAN.
- Zdjęcia z podpisem autora i licencji.
- Dokumentacja producenta.
- **Co jest w środku:** lista komponentów (przejście do ekranu 4).
- Wycena: mediany cen urządzenia.
- Akcje: „Dodaj do zapasu”, „Wystaw ogłoszenie”, „Potwierdzam”, „Edytuj”.

### 6. Dodawanie i edycja komponentu

- Pola: oznaczenie, nazwa, producent, kategoria, opis, link do dokumentacji producenta, link AllDatasheet, zdjęcia.
- Przed zapisem pokazuje podobne istniejące wpisy, żeby nie robić duplikatów.
- Nowy wpis jest widoczny od razu z rangą zaufania „Nowe”.

### 7. Dodawanie i edycja urządzenia

- Pola: producent, model, kategoria, opis, link do dokumentacji, nazwy handlowe, kody EAN, zdjęcia.
- Sekcja „Co jest w środku”: dodawanie komponentów z katalogu z ilością.

## Zapas

### 8. Mój zapas

- Lista pozycji: komponenty luzem i całe urządzenia, z ilością.
- Każda pozycja: przełącznik publiczna / prywatna, liczba usterek.
- Przyciski: „Dodaj pozycję” (wyszukiwanie w katalogu), skan AI.
- Zakładka **„Co mogę zrobić”** (ekran 9).

### 9. Co mogę zrobić

- Lista instrukcji posortowana według tego, ile potrzebnych komponentów mam (np. „3 z 4”).
- Komponenty z urządzeń w zapasie też się liczą.
- Przejście do instrukcji (ekran 11).

### 10. Pozycja zapasu i usterki

- Szczegóły pozycji, ilość, widoczność.
- **Usterki egzemplarza:** lista z opisem (np. „uszkodzone GPU”) i opcjonalnie wskazanym komponentem z bazy; dodawanie i usuwanie.
- Akcja: „Wystaw ogłoszenie” (przenosi przedmiot i usterki do formularza ogłoszenia).

## Społeczność

### 11. Instrukcja

- Tytuł, autor (z rangą), treść w Markdown, zdjęcia.
- **Potrzebne komponenty** z oznaczeniem: mam / brakuje (dla wybranego użytkownika).
- Przy brakującym komponencie: „Kto ma” — osoby z publicznym zapasem i ogłoszenia oddam / sprzedam / wymienię.
- Offline: działa, jeśli instrukcja jest pobrana.

### 12. Lista instrukcji i dodawanie instrukcji

- Lista z wyszukiwaniem i filtrem po komponencie.
- Formularz: tytuł, treść Markdown z podglądem, potrzebne komponenty z ilością, zdjęcia.

### 13. Forum

- Lista wątków (tytuł, autor, liczba odpowiedzi).
- Wątek: posty z autorem i jego rangą, pole odpowiedzi.
- Nowy wątek: tytuł i pierwszy post.
- Wymaga połączenia z serwerem.

## Market

### 14. Lista ogłoszeń

- Filtry typu: oddam / szukam / sprzedam / wymienię; filtr po komponencie lub urządzeniu.
- Karta: tytuł, typ, cena, zdjęcie, odległość, ranga zaufania.
- Przełącznik na mapę (ekran 15), przycisk „Dodaj ogłoszenie”.
- Wymaga połączenia z serwerem.

### 15. Mapa

- Pinezki ogłoszeń z lokalizacją, kolor według typu.
- Filtry typu jak na liście.
- Dotknięcie pinezki: podgląd ogłoszenia i przejście do szczegółów.

### 16. Szczegóły ogłoszenia

- Typ, tytuł, opis, zdjęcia, lokalizacja na małej mapie.
- Cena i dla porównania mediana ceny przedmiotu.
- **Usterki** wystawionego egzemplarza.
- Wystawiający: nick, ranga, przejście do profilu.
- Przejście do przedmiotu w katalogu.
- Akcje dla innych: „Potwierdzam” (głos zaufania, waga zależna od poziomu z limitem).
- Akcje dla autora: „Edytuj”, „Zamknij”, „Oznacz jako sprzedane” (ekran 18).
- „Napisz” (dla innych): otwiera czat z wystawiającym (ekran 18a).

### 17. Dodawanie ogłoszenia

- Typ (oddam / szukam / sprzedam / wymienię).
- Przedmiot: komponent lub urządzenie z katalogu (albo z mojego zapasu).
- Tytuł, opis, cena (tylko „sprzedam”; pod polem podpowiedź z mediany cen).
- Lokalizacja: z GPS albo wskazana na mapie.
- Usterki, zdjęcia.

### 18. Oznaczanie jako sprzedane

- Cena faktycznej sprzedaży.
- Kupujący: wybór użytkownika po nicku.
- Po zatwierdzeniu ogłoszenie się zamyka, a sprzedający i kupujący dostają punkty.

### 18a. Czat

- Jak na OLX: rozmowa przy ogłoszeniu, wiadomości od najstarszej, pole na nową wiadomość.
- Lista rozmów: ogłoszenie, rozmówca, ostatnia wiadomość, znaczek z liczbą nieprzeczytanych (też na zakładce Market).
- Wystawiający widzi osobne rozmowy z każdą osobą, która napisała.
- Odświeżanie co kilka sekund przy otwartej rozmowie (bez powiadomień push).

## Profil

### 19. Mój profil

- Nick, punkty, poziom.
- Historia punktów (za co i ile).
- Moje ogłoszenia, moje instrukcje.
- Linki: ranking, pobrane dane, zmiana serwera, zmiana użytkownika.

### 20. Profil innej osoby i ranking

- Profil: nick, punkty, poziom, publiczny zapas, aktywne ogłoszenia, instrukcje.
- Ranking: lista użytkowników według punktów.

### 21. Pobrane dane (praca lokalna)

- Pobieranie: cała baza komponentów i urządzeń, instrukcje (pojedynczo albo wszystkie).
- Stan: data ostatniej aktualizacji, rozmiar, przycisk „Aktualizuj” (pobiera tylko zmiany).
- Usuwanie pobranych danych.
- Opcja „Pobierz też zdjęcia” (domyślnie wyłączona).

## Asystent AI (opcjonalny)

Szczegóły w `ai_docks/etap_3_frontend_rn.md`:

- **Ekran skanowania:** wybór trybu (płytka PCB / całe urządzenie), aparat lub galeria, historia skanów zapisana na telefonie.
- **Wynik skanu:** zdjęcie z numerowanymi ramkami i lista wykrytych komponentów z pewnością, dokumentacją i akcjami „Popraw”, „Zatwierdź do bazy”, „Dodaj do zapasu”.

## Zachowanie bez internetu

| Działa offline (po pobraniu danych) | Wymaga serwera |
|---|---|
| Wyszukiwarka i szczegóły komponentów i urządzeń | Market, mapa, ogłoszenia |
| Pobrane instrukcje | Forum |
| Historia skanów AI | Nowy skan AI |
| | Zapas, profil, ranking, głosowanie, dodawanie treści |

Ekrany wymagające serwera pokazują bez sieci komunikat zamiast pustej listy.

## Wspólne elementy

- **Ranga zaufania** (Nowe / Potwierdzone / Zaufane / Zweryfikowane) przy komponentach, urządzeniach i ogłoszeniach.
- **Podpis zdjęcia:** autor i licencja, gdy są w bazie.
- **Ranga przy nicku** w ogłoszeniach, instrukcjach i na forum.
- **Klimat post-apo** w wyglądzie; kolory i style w jednym pliku tokenów (jak `theme.ts` w module AI). **[do decyzji]** styl graficzny.

## Do decyzji (zbiorczo)

1. Styl graficzny.
