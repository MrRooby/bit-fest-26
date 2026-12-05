W takim razie traktujemy identyfikację komponentów jako **osobny, niezależny moduł Elektroświadomości**, a nie centralną funkcję całego systemu.

Moduł będzie miał własny pipeline AI, ale zintegruje się z istniejącym backendem i bazą danych.

## **Notatka integracyjna — moduł identyfikacji komponentów**

Moduł opcjonalny

### **1. Miejsce w architekturze**

\#chatgpt-mermaid-\_r_220\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_220\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_220\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_220\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_220\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_220\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_220\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_220\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_220\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_220\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_220\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_220\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_220\_ p{margin:0;}#chatgpt-mermaid-\_r_220\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-\_r_220\_ .label text,#chatgpt-mermaid-\_r_220\_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .node rect,#chatgpt-mermaid-\_r_220\_ .node circle,#chatgpt-mermaid-\_r_220\_ .node ellipse,#chatgpt-mermaid-\_r_220\_ .node polygon,#chatgpt-mermaid-\_r_220\_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .rough-node .label text,#chatgpt-mermaid-\_r_220\_ .node .label text,#chatgpt-mermaid-\_r_220\_ .image-shape .label,#chatgpt-mermaid-\_r_220\_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-\_r_220\_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .rough-node .label,#chatgpt-mermaid-\_r_220\_ .node .label,#chatgpt-mermaid-\_r_220\_ .image-shape .label,#chatgpt-mermaid-\_r_220\_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-\_r_220\_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-\_r_220\_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_220\_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_220\_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-\_r_220\_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_220\_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_220\_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_220\_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-\_r_220\_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-\_r_220\_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_220\_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-\_r_220\_ .icon-shape,#chatgpt-mermaid-\_r_220\_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_220\_ .icon-shape p,#chatgpt-mermaid-\_r_220\_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-\_r_220\_ .icon-shape .label rect,#chatgpt-mermaid-\_r_220\_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_220\_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-\_r_220\_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-\_r_220\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_220\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_220\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_220\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_220\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_220\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_220\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_220\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_220\_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_220\_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_220\_ .node tspan[font-weight="normal"],#chatgpt-mermaid-\_r_220\_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-\_r_220\_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .node rect,#chatgpt-mermaid-\_r_220\_ .node circle,#chatgpt-mermaid-\_r_220\_ .node ellipse,#chatgpt-mermaid-\_r_220\_ .node polygon,#chatgpt-mermaid-\_r_220\_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_220\_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-\_r_220\_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-\_r_220\_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-\_r_220\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_220\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}React NativeFastAPIMariaDBModuł identyfikacjikomponentówYOLO — detekcjaOCR — odczyt oznaczeńVLM — interpretacjaWyszukiwanie datasheetów

Moduł:

- nie wymaga zmian w podstawowym działaniu aplikacji;
- może być wyłączony w konfiguracji;
- komunikuje się z resztą systemu przez API;
- może działać na zewnętrznym GPU lub lokalnie na serwerze self-hostingowym;
- nie powinien blokować działania pozostałych funkcji, jeśli usługa AI jest niedostępna.

### **2. Przepływ użytkownika**

1. Użytkownik otwiera moduł „Identyfikacja komponentów”.
2. Wybiera lub robi zdjęcie urządzenia albo płytki PCB.
3. Backend przyjmuje zdjęcie i tworzy zadanie analizy.
4. YOLO wykrywa komponenty.
5. OCR odczytuje ich oznaczenia.
6. VLM interpretuje komponenty i określa ich prawdopodobną funkcję.
7. System próbuje znaleźć dokładny model oraz dokumentację.
8. Użytkownik otrzymuje raport.
9. Może zatwierdzić identyfikację i dodać komponent do wspólnej bazy Elektroświadomości.

### **3. Integracja z bazą MariaDB**

Proponuję osobne tabele modułu:

| Tabela                             | Przeznaczenie                                    |
| ---------------------------------- | ------------------------------------------------ |
| `component_scans`                  | sesje analiz zdjęć                               |
| `component_scan_images`            | zdjęcia źródłowe                                 |
| `component_detections`             | wykryte komponenty i bbox                        |
| `component_identifications`        | wyniki OCR, VLM i kandydaci MPN                  |
| `component_identification_sources` | źródła i datasheety potwierdzające identyfikację |

Istniejąca tabela `components` pozostaje wspólną bazą komponentów. Moduł nie powinien automatycznie dodawać do niej każdego wyniku AI. Najpierw użytkownik zatwierdza identyfikację.

Relacja:

\#chatgpt-mermaid-\_r_221\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_221\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_221\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_221\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_221\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_221\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_221\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_221\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_221\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_221\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_221\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_221\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_221\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_221\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_221\_ p{margin:0;}#chatgpt-mermaid-\_r_221\_ .entityBox{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_221\_ .relationshipLabelBox{fill:rgb(48, 48, 48);opacity:0.7;background-color:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_221\_ .relationshipLabelBox rect{opacity:0.5;}#chatgpt-mermaid-\_r_221\_ .labelBkg{background-color:rgba(48, 48, 48, 0.5);}#chatgpt-mermaid-\_r_221\_ .edgeLabel{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_221\_ .edgeLabel .label rect{fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_221\_ .edgeLabel .label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_221\_ .edgeLabel .label{fill:rgb(31, 78, 148);font-size:14px;}#chatgpt-mermaid-\_r_221\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_221\_ .edge-pattern-dashed{stroke-dasharray:8,8;}#chatgpt-mermaid-\_r_221\_ .node rect,#chatgpt-mermaid-\_r_221\_ .node circle,#chatgpt-mermaid-\_r_221\_ .node ellipse,#chatgpt-mermaid-\_r_221\_ .node polygon{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-\_r_221\_ .relationshipLine{stroke:rgb(175, 175, 175);stroke-width:1px;fill:none;}#chatgpt-mermaid-\_r_221\_ .marker{fill:none!important;stroke:rgb(175, 175, 175)!important;stroke-width:1;}#chatgpt-mermaid-\_r_221\_ [data-look=neo].labelBkg{background-color:rgba(48, 48, 48, 0.5);}#chatgpt-mermaid-\_r_221\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_221\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_221\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_221\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_221\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_221\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_221\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_221\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_221\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}COMPONENT_SCANSCOMPONENT_SCAN_IMAGESCOMPONENT_DETECTIONSCOMPONENT_IDENTIFICATIONSCOMPONENT_IDENTIFICATION_SOURCESCOMPONENTScontainsproducesanalyzed_assupported_byconfirmed_component

### **4. API modułu**

Proponowane endpointy:

| Metoda | Endpoint                                      | Funkcja                                 |
| ------ | --------------------------------------------- | --------------------------------------- |
| POST   | `/api/identification/scans`                   | Utworzenie analizy i przesłanie zdjęcia |
| GET    | `/api/identification/scans/{id}`              | Status i wynik analizy                  |
| GET    | `/api/identification/scans/{id}/detections`   | Lista wykrytych elementów               |
| GET    | `/api/identification/detections/{id}`         | Szczegóły komponentu                    |
| POST   | `/api/identification/detections/{id}/confirm` | Zatwierdzenie identyfikacji             |
| POST   | `/api/identification/detections/{id}/correct` | Poprawienie wyniku przez użytkownika    |

Wyniki analizy powinny mieć statusy `queued`, `processing`, `completed`, `failed`.

### **5. Struktura backendu**

```
backend/
├── app/
│   ├── modules/
│   │   └── identification/
│   │       ├── router.py
│   │       ├── service.py
│   │       ├── schemas.py
│   │       ├── models.py
│   │       ├── repository.py
│   │       └── ai/
│   │           ├── detector.py
│   │           ├── ocr.py
│   │           ├── vlm.py
│   │           ├── datasheet_search.py
│   │           └── pipeline.py
│   └── main.py
```

Dzięki temu logika AI jest oddzielona od routingu API i pozostałych modułów aplikacji.

### **6. Gdzie uruchamiać modele?**

Zalecam oddzielenie ich od głównego procesu FastAPI.

| Komponent       | Miejsce działania                      |
| --------------- | -------------------------------------- |
| FastAPI         | główny backend                         |
| YOLO            | osobny worker GPU                      |
| OCR             | worker AI lub backend                  |
| VLM             | zewnętrzne API albo lokalny serwer GPU |
| MariaDB         | główna baza                            |
| Zdjęcia i cropy | magazyn plików                         |

W Docker Compose można dodać usługę `identification-worker`. FastAPI przekazuje jej zadania, a worker zapisuje wyniki przez warstwę serwisową/repository.

Ważne: przy self-hostingu użytkownik powinien móc skonfigurować backend bez GPU. Wtedy moduł może korzystać z zewnętrznego API VLM albo pozostać wyłączony.

### **7. Tryb offline i self-hosting**

- Aplikacja mobilna nie wykonuje inferencji.
- Analiza zdjęć wymaga dostępu do serwera.
- Wyniki identyfikacji można zapisać lokalnie na telefonie.
- Self-hosting może korzystać z lokalnych modeli, jeżeli sprzęt na to pozwala.
- Konfiguracja powinna pozwalać wybrać dostawcę VLM i lokalizację modelu.
- Jeżeli AI jest niedostępne, pozostałe funkcje Elektroświadomości nadal działają.

### **8. Granice odpowiedzialności modułu**

Moduł identyfikacji:

- wykrywa komponenty;
- rozpoznaje typ i funkcję;
- odczytuje oznaczenia;
- proponuje producenta i numer katalogowy;
- wyszukuje dokumentację;
- zwraca poziom pewności i dowody.

Moduł identyfikacji **nie**:

- wycenia komponentów;
- testuje ich sprawności;
- automatycznie publikuje komponentów w markecie;
- modyfikuje wspólnej bazy bez zatwierdzenia.

### **9. Kolejność implementacji**

1. Utworzyć niezależny moduł FastAPI.
2. Dodać modele i migracje MariaDB.
3. Zaimplementować upload zdjęcia i zapis analizy.
4. Dodać YOLO i crop extraction.
5. Dodać OCR.
6. Dodać VLM i ustrukturyzowany raport.
7. Dodać wyszukiwanie datasheetów.
8. Zintegrować zatwierdzanie wyników z `components`.
9. Dodać ekran modułu w React Native.
10. Dodać usługę do Docker Compose i konfigurację self-hostingu.

**Decyzja architektoniczna:** moduł powinien być luźno powiązany z resztą Elektroświadomości. Jego wyniki mogą zasilać wspólną bazę komponentów, ale jego awaria lub wyłączenie nie może wpływać na market, społeczność, mapę ani instrukcje.