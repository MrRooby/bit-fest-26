# Plan ekranu HTML — Interaktywna wycena elektrośmieci z kaczką („Elektroświadomość”)

## 1. Dosłowny opis wymagań użytkownika (zapisany w całości)

> zrób mi teraz taki ekran w html że kaczka pokazuje na 4 różne rzeczy które wyskakują sizem (od size 0) po kolei jak na nie wskazuje. niech to będą zdjęcia różnych komponentów. zrób to tak że najpierw pokażesz animację gdzie uploaduje się zdjęcie (z kilkoma częściami komputerowymi co ważne spójnie z tymi które potem opiszę) i potem szybko wchodzi na ekran nasza kaczka (dopracuj nogi żeby nie wylatttywały z ciała i też były animowane, może wchodzić lekko robotycznie i przesuwa to zdjęcie ta nasza kaczka na bok (wszyskto widzimy w 2d, jeśli chcesz renderować to jak już super szybkie eevee albo coś innego że 1s na klatkę będzie praktycznie). kiedy je przesunie to niech wyciąga z narożników właśnie zdjęcia (i na tych 4 zdjęciach są osobno te komponenty które były na zdjęciu pierwszym) i wtedy pojawia się dymek i kaczka mówi 'dzięki za zdjęcie. oto kilka najcenniejszych komonentów które na nim zauważyliśmy' i od razu z potencjalnymi cenami (jako dzieci tych zdjęć pod nimi) i potem te zdjęcia zbiera i się pomniejszają do jej rączki i wrzuca do worka (skrzecząc ZRÓBMY TERAZ PODSUMOWANIE) oraz wrzuca tam pozostałe, np. 3 części które były jeszcze na zdjęciu ale nie były w tych 4 najcenniejszych (mówiąc 'wrzućmy pozostałe z twojego zdjęcia'). następnie worek wyskakuje na cały ekran tak że widzimy tylko środek worka (czyli staje się naszym tłem) i zaczynają się pojawiać napisy ile rzeczy było w worku, łączna wartość rzeczy, po prostu ładne podusmowanie oraz wielki przycisk utwórz ogłoszenie. zanotuj cały ten plan sobie dosłownie żebyś go nie zapomniał oraz zaplanuj jak zrobić to bardzo porządnie i estetycznie tak jak to opisałem

---

## 2. Architektura i plan estetycznej realizacji

### A. Spójność zdjęć komponentów (100% zgodności)
- Generujemy **jedno realistyczne zdjęcie flat-lay (z góry)** przedstawiające **7 rozłożonych komponentów komputerowych** na ciemnej macie antystatycznej (ESD):
  - **4 najcenniejsze komponenty** (wyskakują z 4 narożników):
    1. Karta graficzna (GPU) — `~280 zł`
    2. Procesor (CPU) — `~190 zł`
    3. Pamięć RAM DDR4 — `~110 zł`
    4. Dysk SSD M.2 NVMe — `~130 zł`
  - **3 pozostałe komponenty** (dorzucane później do worka):
    5. Wentylator 120 mm — `~25 zł`
    6. Kable SATA / zasilające — `~15 zł`
    7. Karta sieciowa / moduł Wi-Fi — `~35 zł`
- **Wszystkie 7 pojedynczych zdjęć** wycinamy bezpośrednio z tego samego zdjęcia głównego (`assets/parts/`), dzięki czemu użytkownik widzi dokładnie te same egzemplarze na zdjęciu zbiorczym i na pojedynczych kartach.

### B. Poprawka modelu kaczki w Blenderze + ultraszybkie sprite'y 2D (EEVEE)
- **Naprawa nóg w `build_duck.py`**:
  - Dodanie kości `Leg_L` oraz `Leg_R` jako dzieci `Body` z zawiasami biodrowymi osadzonymi głęboko wewnątrz dolnej części tułowia (`z = 0.092`), a same nogi wydłużone w górę z zaokrąglonym biodrem — nogi nigdy nie odrywają się ani nie wylatują z ciała podczas chodzenia, pochylania czy twerkowania.
  - Nowa animacja `Walk_Robotic` (lekko sztywny, rytmiczny chód robotyczny z naprzemiennym ruchem nóg i lekkim bujaniem korpusu).
- **Szybki eksport 2D klatek w EEVEE (`film_transparent = True`, 512×512, 8 próbek ≈ 0,15 s/klatkę)**:
  - `walk_0..3.png` — cykl robotycznego chodu z profilu/3/4
  - `push.png` — kaczka opiera się i przesuwa zdjęcie na bok
  - `idle_closed.png` / `talk_open.png` — kaczka na wprost z zamkniętym i otwartym dziobem (do kłapania podczas dymków)
  - `point_tl.png`, `point_tr.png`, `point_bl.png`, `point_br.png` — kaczka wskazująca skrzydełkiem na 4 narożniki (z otwartym/kłapiącym dziobem)
  - `gather.png` — kaczka zbierająca karty do skrzydełka i wrzucająca do worka

### C. Scenariusz animacji w HTML (`duck-demo/index.html`) — 7 płynnych aktów
1. **Akt 1 — Upload zdjęcia (0,0 s – 3,2 s)**
   - Industrialny, post-apo interfejs „Elektroświadomość” (ciemny grafit, miedź/mosiądz `#d48c3e`, patyna `#2fa896`).
   - Animowana strefa dropzone: plik `moje_czesci_pc.jpg` wpada do strefy, pasek skanowania AI przelatuje po zdjęciu, zdjęcie z 7 komponentami ląduje centralnie na scenie.
2. **Akt 2 — Robotyczne wejście kaczki i przesunięcie zdjęcia na bok (3,2 s – 5,6 s)**
   - Kaczka wchodzi z prawej strony szybkim, lekko robotycznym krokiem (`walk_0..3` z subtelnym mechanicznym krokiem w CSS), podchodzi do zdjęcia i **przesuwa je na lewy bok** (zmniejszając je do estetycznej ramki podglądu z etykietą „Twoje zdjęcie”).
3. **Akt 3 — Wyciąganie 4 najcenniejszych komponentów z narożników + dymek + ceny (5,6 s – 11,5 s)**
   - Nad kaczką pojawia się estetyczny dymek, dziób kłapie, a tekst wypisuje się dynamicznie:
     *„Dzięki za zdjęcie. Oto kilka najcenniejszych komponentów, które na nim zauważyliśmy”*
   - Kaczka po kolei wskazuje skrzydełkiem na 4 narożniki (`LG → PG → LD → PD`).
   - Przy każdym wskazaniu karta danego komponentu **wyskakuje od `scale(0)` (`size 0` → `1`)** z efektem sprężystym (`cubic-bezier(0.34, 1.56, 0.64, 1)`).
   - Każda karta ma **pod sobą (jako dziecko elementu karty)** estetyczny badge z nazwą i **potencjalną ceną** (np. `~280 zł`).
4. **Akt 4 — Zbieranie 4 zdjęć do skrzydełka i wrzut do worka (11,5 s – 15,0 s)**
   - Obok kaczki wyskakuje otwarty **worek jutowy na elektrośmieci**.
   - Kaczka skrzeczy (wyrazisty dymek z lekkim drżeniem + kłapiący dziób):
     *„ZRÓBMY TERAZ PODSUMOWANIE!”*
   - Wszystkie 4 karty odrywają się, lecą łukiem i **pomniejszają się do jej skrzydełka**, po czym wpadają do worka (worek podskakuje i świeci licznikiem `4`).
5. **Akt 5 — Dorzucenie pozostałych 3 części ze zdjęcia (15,0 s – 18,5 s)**
   - Dymek zmienia się na:
     *„Wrzućmy pozostałe z Twojego zdjęcia”*
   - Z miniatury oryginalnego zdjęcia po lewej wyskakują kolejno **3 pozostałe części** (wentylator, przewody SATA, moduł Wi-Fi), lecą przez skrzydełko i wpadają do worka (licznik rośnie `5 → 6 → 7`).
6. **Akt 6 — Zoom worka na cały ekran (18,5 s – 20,2 s)**
   - Worek gwałtownie i płynnie powiększa się na cały ekran (`scale`), aż kamera „wpada” do środka — **wnętrze worka (ciemna tekstura tkaniny jutowej z ciepłą winietą) staje się nowym tłem całego ekranu**.
7. **Akt 7 — Podsumowanie + wielki przycisk „UTWÓRZ OGŁOSZENIE” (20,2 s+)**
   - Na tle wnętrza worka kolejno wjeżdżają:
     - Nagłówek: **Podsumowanie Twojego worka elektrośmieci**
     - Liczba rzeczy w worku: **7 komponentów** (4 najcenniejsze + 3 pozostałe)
     - Animowany licznik łącznej wartości: **0 zł → 785 zł**
     - Czytelna lista wszystkich 7 komponentów z miniaturkami i cenami
     - Wielki, efektowny przycisk CTA: **`UTWÓRZ OGŁOSZENIE`** (po kliknięciu pokazuje potwierdzenie utworzenia ogłoszenia / szkic, plus dyskretny przycisk „Odtwórz animację od nowa” w rogu).
