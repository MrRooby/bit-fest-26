# Dane o elektrośmieciach na Landing Page (Polska, Europa, Świat)

Zestawienie zweryfikowanych statystyk dotyczących generowania i zbiórki zużytego sprzętu elektrycznego i elektronicznego (ZSEE / *e-waste*), przygotowane pod sekcje informacyjne, kafelki (KPI) oraz animowane liczniki na landing page projektu **Bimity (Elektroświadomość)**.

---

## 1. Szybki podgląd – kafelki liczbowe (Hero / Bento Grid)

Najważniejsze liczby gotowe do bezpośredniego wrzucenia w karty na stronie:

| Region | Roczna skala elektrośmieci | Na 1 mieszkańca / rok | Poziom oficjalnego recyklingu / zbiórki |
| :--- | :--- | :--- | :--- |
| **Świat** | **62 mln ton** | **7,8 kg** | **22,3%** (77,7% przepada poza systemem) |
| **Europa** | **13,1 mln ton** | **17,6 kg** *(1. miejsce na świecie)* | **42,8%** (ponad połowa poza obiegiem) |
| **Unia Europejska** | **~5,5 mln ton** *(zebranych)* | **32,4 kg** kupowanych vs **12,3 kg** zbieranych | **~39%** względem sprzętu wprowadzanego |
| **Polska** | **~520–606 tys. ton** | **29,4 kg** nowego sprzętu vs **16,6 kg** zebranego | Ponad **1 mln ton** nowej elektroniki trafia co roku na polski rynek |

---

## 2. Szczegółowe dane według regionu

### Świat
*(Źródło: ONZ – ITU & UNITAR, Global E-waste Monitor 2024)*

- **62 miliony ton (62 mld kg)** elektrośmieci powstaje rocznie na świecie — to wzrost o **82%** od 2010 roku.
- **7,8 kg** — tyle elektroodpadów generuje statystyczny mieszkaniec Ziemi w ciągu roku.
- **Tylko 22,3%** (ok. 13,8 mln ton) jest oficjalnie zbierane i poddawane bezpiecznemu recyklingowi. Pozostałe **48,2 mln ton** trafia na wysypiska, do nieformalnego demontażu lub zalega w domach.
- **5× szybciej** — tempo przyrostu elektrośmieci na świecie jest pięciokrotnie wyższe niż tempo wzrostu udokumentowanego recyklingu.
- **82 miliony ton do 2030 roku** — prognozowana roczna produkcja elektrośmieci na koniec dekady (przyrost o ok. **2,6 mln ton rocznie**).
- **91 mld USD** — szacunkowa wartość surowców (złota, miedzi, żelaza, metali ziem rzadkich i krytycznych) zamkniętych w rocznej masie elektrośmieci. Z powodu braku odzysku co roku bezpowrotnie tracimy surowce warte **62 mld USD**.

### Europa i Unia Europejska
*(Źródła: Global E-waste Monitor 2024; Eurostat WEEE Statistics – publikacja 2026 za rok 2024)*

- **13,1 miliona ton** elektrośmieci powstaje rocznie w całej Europie (ok. **21%** globalnej góry elektroodpadów).
- **17,6 kg na osobę rocznie** — Europa generuje **najwięcej elektrośmieci per capita na świecie** (ponad dwukrotnie więcej niż średnia globalna).
- **42,8%** — europejski wskaźnik udokumentowanej zbiórki i recyklingu (7,5 kg na osobę). Choć Europa jest światowym liderem zbiórki, wciąż **ponad 7,5 mln ton** europejskiej elektroniki rocznie wymyka się z oficjalnego obiegu.
- **Luka w Unii Europejskiej (Eurostat):**
  - Na rynek UE wprowadza się średnio **32,4 kg nowego sprzętu** elektrycznego i elektronicznego na mieszkańca rocznie.
  - Do punktów zbiórki wraca zaledwie **12,3 kg na mieszkańca** (łącznie ok. **5,5 mln ton** w UE).
  - Różnica (**ponad 20 kg na osobę rocznie**) to urządzenia chomikowane w szufladach i piwnicach albo wyrzucane do odpadów zmieszanych.

### Polska
*(Źródła: GIOŚ / rejestr BDO, Eurostat 2026 za rok 2024, Global E-waste Monitor 2024)*

- **Ponad 1,07 mln ton nowego sprzętu** (**29,37 kg na mieszkańca**) trafia każdego roku na polski rynek.
- **Ok. 520–606 tys. ton** wynosi roczna masa wytwarzanych / oficjalnie zbieranych elektroodpadów w Polsce:
  - wg metodologii ONZ (*Global E-waste Monitor 2024*): ok. **520 tys. ton** wygenerowanych elektroodpadów bazowo (szacunki krajowych organizacji odzysku wskazują nawet do **20–22 kg/osobę**),
  - wg najnowszych danych *Eurostatu / GIOŚ* (za 2024 r.): **ok. 606 tys. ton** oficjalnie zebranego zużytego sprzętu, czyli **16,56 kg na mieszkańca** (powyżej średniej UE wynoszącej 12,3 kg).
- **Problem „szufladowych złóż”:** Mimo relatywnie dobrego poziomu zbiórki ciężkiego AGD, ogromna część drobnej elektroniki (stare telefony, zasilacze, routery, płytki PCB, sprzęt audio/IT) zalega latami w polskich domach lub ląduje w zwykłym koszu — podczas gdy większość zawartych w nich komponentów jest nadal w pełni sprawna.

---

## 3. Przeliczniki pod animowany licznik „na żywo” (JS Counter)

Jeśli na landing page'u ma znaleźć się licznik tykający w czasie rzeczywistym (*„Od wejścia na stronę na świecie przybyło…”*), można użyć poniższych wartości przeliczeniowych:

| Skala | Na dzień | Na godzinę | Na minutę | Na sekundę (do kodu JS) |
| :--- | :--- | :--- | :--- | :--- |
| **Świat** *(62 mln t / rok)* | 169 863 ton | 7 078 ton | 118 ton | **1 966 kg / s** *(~2 tony/s)* |
| **Europa** *(13,1 mln t / rok)* | 35 890 ton | 1 495 ton | 24,9 tony | **415 kg / s** |
| **Polska** *(~600 tys. t / rok)* | 1 644 tony | 68,5 tony | 1 142 kg | **19 kg / s** |

---

## 4. Obrazowe porównania (do sekcji Storytelling / Infografika)

- **Korek wokół równika:** 62 mln ton światowych elektrośmieci zmieściłoby się w **1,55 mln czterdziestotonowych ciężarówek TIR**. Ustawione zderzak w zderzak utworzyłyby nieprzerwany sznur owijający kulę ziemską wzdłuż równika.
- **Kopalnia w szufladzie:** W 1 tonie płyt głównych i telefonów komórkowych znajduje się nawet **kilkadziesiąt do stu razy więcej złota** niż w 1 tonie wydobywanej rudy złota, a do tego sprawne kondensatory, mikrokontrolery, gniazda i układy scalone, których wyprodukowanie od zera pochłonęło już energię i surowce.
- **Jedno urządzenie padło – setka części żyje:** Uszkodzony zasilacz czy pęknięta matryca zamienia cały sprzęt w „odpad”, mimo że **90% elementów na płytce PCB nadal działa** i może posłużyć do naprawy innego urządzenia albo nowego projektu DIY.

---

## 5. Propozycje krótkich tekstów (Copy) na Landing Page

### Wariant 1 – Mocne otwarcie (Hero subheadline)
> Co sekundę na świecie lądują na śmietniku **prawie 2 tony elektroniki**. W samej Polsce kupujemy ponad **milion ton** nowego sprzętu rocznie, a tysiące sprawnych układów scalonych, silników i czujników giną pod prasą utylizacyjną. **Bimity** zmienia elektrośmieci z powrotem w zasoby.

### Wariant 2 – Sekcja 3 kolumn (Problem w liczbach)
- **62 000 000 ton na świecie** — Tyle elektrośmieci ludzkość generuje w rok. Zaledwie **22,3%** trafia do oficjalnego recyklingu, a surowce warte **62 mld dolarów** przepadają.
- **17,6 kg na Europejczyka** — Europa produkuje najwięcej elektroodpadów na mieszkańca na całej planecie — łącznie **13,1 mln ton** rocznie.
- **600+ tys. ton w Polsce** — Tyle zużytej elektroniki zbieramy co roku w kraju, podczas gdy na rynek trafia niemal dwa razy tyle nowego sprzętu (**29,4 kg na osobę**).

### Wariant 3 – Call to Action (Most do funkcji aplikacji)
> Recykling hutniczy to ostateczność — **ponowne użycie (reuse) jest o rząd wielkości czystsze**. Zeskanuj płytkę, sprawdź co w niej siedzi, dodaj do swojego zapasu albo oddaj komuś z sąsiedztwa, kto właśnie szuka dokładnie tego układu.

---

## 6. Źródła (do przypisów w stopce strony)

1. **UNITAR & ITU (ONZ)** – *The Global E-waste Monitor 2024* (ewastemonitor.info / itu.int).
2. **Eurostat** – *Waste statistics – electrical and electronic equipment (WEEE)*, zestawienie za rok sprawozdawczy 2024 (ec.europa.eu/eurostat).
3. **Główny Inspektorat Ochrony Środowiska (GIOŚ) / BDO** – Raporty o funkcjonowaniu gospodarki zużytym sprzętem elektrycznym i elektronicznym w Polsce.
