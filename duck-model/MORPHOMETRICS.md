# Morfometria i proporcje modelu kaczki (*Anas platyrhynchos domesticus*)

Model 3D białej kaczki w stylu steampunk/post-apo został zaprojektowany jako połączenie:
1. **Rzeczywistych proporcji anatomicznych kaczki domowej rasy Pekin (*Anas platyrhynchos*)** z literatury zoometrycznej i ornitologicznej.
2. **Minimalistycznej, czystej sylwetki** z białych referencji (gładki biały korpus przechodzący płynnie w szyję i głowę, krótkie zaokrąglone ruchome skrzydełka, pomarańczowy dziób i płetwiaste łapki).
3. **Akcesoriów steampunk/post-apo** z pierwszej referencji (duże okrągłe mosiężne gogle z turkusowymi soczewkami i skórzanym paskiem oraz przekrzywiony cylindryczny kapelusz z patyną miedzianą i zębatką).

## Zestawienie wymiarów z literatury naukowej vs model (1 jednostka Blendera = 1 metr)

| Cecha morfometryczna | Kaczka Pekin (literatura naukowa) | Model 3D (`duck_steampunk.blend`) | Uwagi projektowe |
| :--- | :--- | :--- | :--- |
| **Całkowita długość ciała** | 40,8 – 46,3 cm | ~39 cm (wysokość stojąca bez czapki; ~44 cm z czapką) | Wyprostowana, sympatyczna postura z referencji |
| **Długość tułowia (Trunk Length)** | 25,0 – 27,6 cm | ~22,5 cm (korpus + ogonek) | Zaokrąglony tułów z charakterystycznym ogonkiem |
| **Obwód klatki piersiowej (Chest Girth)** | 33,0 – 37,0 cm (średnica ekwiw. ~11,5 cm) | ~14–16 cm (stylizacja „chubby”) | Delikatnie pełniejszy brzuszek dla spójności z kreskówkową sylwetką |
| **Długość mostka / grzebienia (Keel)** | 12,8 – 13,6 cm | ~13,5 cm | Profil przedniej linii piersi i brzucha |
| **Długość szyi (Neck Length)** | 14,0 – 21,0 cm (rozciągnięta) | ~10–11 cm (w naturalnym ugięciu) | Płynne, jednolite przejście siatki korpus → szyja → głowa |
| **Długość głowy (Head Length)** | 5,5 – 7,5 cm (czaszka) | ~9,6 cm (z objętością piór i stylizacją) | Zapewnia miejsce na duże gogle i przekrzywiony kapelusz |
| **Długość / szerokość dzioba (Bill)** | 4,9 – 6,5 cm / 1,7 – 2,5 cm | 5,8 cm / 3,8 cm | Realistyczna długość + lekko poszerzona „łyżkowata” końcówka |
| **Długość skoku (Shank / Tarsus)** | 6,2 – 6,9 cm | 6,5 cm | Dokładne odwzorowanie długości skoku + płetwiaste stopy ~6,4 cm |
| **Skrzydła (Wing)** | 24,0 – 28,0 cm (lotki) | 12,5 cm (stylizowane łopatki) | Zrigowane na kościach `Wing_L` / `Wing_R` do płynnego machania |

## Źródła naukowe

- **Kokoszyński, D., et al. (2019)** – badania morfometryczne i wydajności rzeźnej kaczek Pekin (długość ciała, mostka, obwód klatki, długość skoku).
- **Stęczny, K., et al. (2017)** – analiza cech biometrycznych kaczek rasy Pekin w 7. tygodniu życia.
- **Yakubu, A., et al.** – *Multivariate Path Analysis of Body Dimensions of Khaki Campbell and Pekin Ducks* (Tropentag).
- **Ahmad, et al. (2021)** – *Morphology, Morphometry, Growth Performance and Carcass Characteristics of Pekin, Nageswari and Their F1 Crossbred Ducks*, Korean Journal of Poultry Science.
- **Prasetyo, et al. (2026)** – *Morphometric characterization of four Indonesian duck populations (Anas platyrhynchos)*, Cogent Food & Agriculture.

## Rig i animacje

- **Armature (`Duck_Rig`)**: `Root` → `Body` → (`Butt`, `Wing_L`, `Wing_R`, `Head` → `Beak_Upper`, `Beak_Lower`).
- **Dziób dwuczęściowy**: rozdzielony na górną i dolną szczękę (`Duck_Bill_Upper`, `Duck_Bill_Lower`) + prosty języczek w środku (`Duck_Tongue`), spięte pod kości `Beak_Upper` / `Beak_Lower`.
- **4 gotowe zapętlone animacje (30 FPS)** zapisane w `.blend` (Dope Sheet / Action Editor + NLA) oraz wyeksportowane wszystkie do `.glb`:
  - `Twerk_Talk_Wave` *(aktywna domyślnie w `.blend`, 60 kl.)* — kaczka twerkuje, macha skrzydełkami i jednocześnie kłapie dziobem.
  - `Twerk_Loop` *(32 kl.)* — czysty szybki twerk z pochyleniem tułowia, podrzutami i kołysaniem kupra (`Butt`).
  - `Talk_Loop` *(40 kl.)* — mówienie/kwakanie dziobem z gestykulacją głową i skrzydełkami (idealne pod chatbota AI).
  - `Wing_Wave_Loop` *(60 kl.)* — samo machanie skrzydełkami.
- **Pliki wyjściowe**:
  - `duck_steampunk.blend` – pełna scena Blendera (model, rig, animacja, materiały PBR, studio 3-punktowe).
  - `duck_steampunk.glb` – gotowy do użycia animowany model 3D dla aplikacji webowych (Three.js / React Three Fiber / `<model-viewer>`).
  - `build_duck.py` – skrypt w Pythonie pozwalający w całości odtworzyć i zmodyfikować model jednym poleceniem.
