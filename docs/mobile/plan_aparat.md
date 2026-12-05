# Plan: robienie zdjęć telefonem (Android), warstwa natywna i API

Zakres: wszystko między przyciskiem „zrób zdjęcie” a odpowiedzią backendu, czyli uprawnienia Androida, aparat, galeria, obróbka pliku, przechowywanie na telefonie i upload. **Bez GUI.** Ekrany, `ScanImageOverlay`, karty wyników i lokalna historia skanów w SQLite to osobne zadania (`ai_docks/etap_3_frontend_rn.md`, `GUI.md` na branchu FARTEK-API).

Moduł wystawia GUI funkcje i stany. Nie rysuje niczego poza ewentualnym wizjerem w wariancie B (patrz 1.2).

---

## 0. Stan wyjściowy (grudzień 2026)

| Co | Stan | Skąd |
|---|---|---|
| Aplikacja mobilna | **nie istnieje** w żadnym branchu (brak `mobile/`, `package.json`) | `git ls-tree` wszystkich branchy |
| Skan AI | `POST /api/identification/identify`, synchroniczny, `multipart` (`file`, `scan_type`) | `backend/app/modules/identification/router.py` |
| Status AI | `GET /api/identification/status` → `enabled`, `max_image_mb` (domyślnie 10), `provider_type` | `docs/vlm/api_contract.md` |
| Zdjęcia rekordów | `POST /api/images` (`file`, `item_type`, `item_id`), nagłówek `X-User`, limit 25 MB | `API.md` i `backend/app/modules/images/` na FARTEK-API |
| Wybór serwera | adres wpisywany przez użytkownika, `GET /server` | `GUI.md`, `PLAN.md` (self-hosting) |

### 0.1. Fakty z backendu, które wpływają na telefon

1. **Formaty:** oba endpointy przyjmują tylko **JPEG, PNG i WEBP** (Pillow, `ALLOWED_FORMATS`). Formaty HEIC i HEIF, w których część telefonów zapisuje zdjęcia w galerii, dostaną `415`. Telefon musi zawsze wysyłać JPEG.
2. **Limit pikseli:** backend odrzuca obrazy powyżej 25 Mpx (`MAX_IMAGE_PIXELS`) kodem `413`. Aparaty 50, 108 i 200 Mpx łatwo go przekraczają, więc telefon musi zmniejszać zdjęcie przed wysłaniem.
3. **Orientacja:** backend robi `exif_transpose`, a `bbox` w wyniku jest liczony względem obrazu po obrocie. Zdjęcie wyświetlane potem na telefonie musi mieć tę samą orientację w pikselach, inaczej ramki będą przesunięte.
4. **Rozdzielczość dla VLM:** backend skaluje do 1280 px (`IDENTIFICATION_MAX_IMAGE_PX`). Wysyłanie więcej niż około 1600 px nic nie daje, wydłuża tylko upload.
5. **Dwa formaty błędów:**
   - `/api/identification/*` zwraca `{"error": "<kod>", "message": "<tekst PL>"}`;
   - `/api/images` używa `HTTPException`, więc zwraca `{"detail": "<tekst PL>"}`.

   Klient uploadu musi obsłużyć oba.
6. **`/api/images` wymaga istniejącego rekordu:** `_ensure_item_exists` zwraca `404`, jeśli komponentu, urządzenia, ogłoszenia lub instrukcji jeszcze nie ma. W formularzach typu „Dodaj komponent ze zdjęciami” zdjęcia trzeba trzymać lokalnie, utworzyć rekord, a dopiero potem je wysłać (kolejka, sekcja 2.6).
7. **Rate limit AI:** 30 zapytań na minutę na IP (`429` z `Retry-After`). Przy `503 ai_busy` również jest `Retry-After`.
8. **Czas odpowiedzi AI:** `VLM_TIMEOUT_SECONDS=60`. Kontrakt zaleca timeout klienta co najmniej 75 s.

### 0.2. Rozbieżność do wyjaśnienia w zespole

`ai_docks/etap_3_frontend_rn.md` opisuje asynchroniczny przepływ: `POST /api/identification/scans` → `202` + `scan_id` → polling. Backend tego nie ma, ma tylko synchroniczne `/identify`. Ten plan trzyma się kodu. Jeśli zespół wróci do kolejki skanów, zmieni się tylko `upload.ts` (sekcja 2.5).

---

## 1. Decyzje [do decyzji]

### 1.1. Expo czy goły React Native

**Proponuję Expo** (managed workflow z dev buildem, nie Expo Go). Powody:

- gotowe moduły: `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-sqlite`, `expo-build-properties`;
- uprawnienia i ustawienia manifestu deklaruje się w `app.json` przez config plugins, bez ręcznej edycji `AndroidManifest.xml`;
- ten sam kod da się później zbudować na iOS.

Goły React Native daje pełną kontrolę nad projektem Androida, ale każde uprawnienie i moduł natywny trzeba konfigurować ręcznie. Na hackathon to za drogo.

Wersje bibliotek przypiąć według aktualnego Expo SDK w chwili tworzenia projektu (`npx expo install`). API `expo-image-manipulator` i `expo-file-system` zmieniało się między wersjami SDK, więc sprawdzić dokumentację dla wybranej wersji.

### 1.2. Aparat systemowy czy własny wizjer

| | **A: aparat systemowy** (`expo-image-picker`) | **B: własny wizjer** (`react-native-vision-camera`) |
|---|---|---|
| Jak działa | Intent `ACTION_IMAGE_CAPTURE`, otwiera się aplikacja aparatu telefonu | Podgląd z kamery renderowany w naszym ekranie |
| Ilość kodu | mała | duża (ekran wizjera to w praktyce GUI) |
| Kontrola | brak: rozdzielczość, ostrość i flesz ustawia użytkownik w aparacie | wybór rozdzielczości, tap-to-focus, latarka, zoom |
| Ryzyka | ubicie naszej aktywności przez system (2.2), różne aplikacje aparatu u producentów | uprawnienia, cykl życia kamery, wydajność, testy na wielu urządzeniach |
| Expo Go | działa | wymaga dev builda |

**Proponuję A.** B warto rozważyć tylko wtedy, gdy:

- zespół od GUI chce wizjer w klimacie aplikacji (post-apo), albo
- testy pokażą, że zdjęcia płytek z aparatu systemowego są zbyt nieostre, żeby odczytać oznaczenia SMD (latarka i makro w B pomagają).

Moduł projektujemy tak, żeby B dało się dołożyć później. `capture.ts` zwraca ten sam typ wyniku, a reszta potoku się nie zmienia.

Dalej plan zakłada **Expo + A**.

---

## 2. Architektura modułu

```text
mobile/src/modules/camera/
├── types.ts           # LocalPhoto, PhotoError, CaptureResult
├── permissions.ts     # stan i prośba o CAMERA
├── capture.ts         # takePhoto(), pickFromGallery(), recoverPendingCapture()
├── processImage.ts    # obrót wg EXIF, skalowanie, JPEG bez metadanych
├── photoStore.ts      # trwałe pliki w katalogu aplikacji, sprzątanie
├── upload.ts          # multipart, timeout, mapowanie błędów obu formatów
├── uploadQueue.ts     # zdjęcia czekające na rekord lub na sieć
└── index.ts           # publiczne API modułu dla GUI
```

Ścieżka zgodna z `etap_3_frontend_rn.md` (`mobile/src/modules/...`). Moduł identyfikacji (`mobile/src/modules/identification/`) i formularze katalogu, ogłoszeń i instrukcji korzystają z `camera/` i niczego nie duplikują.

### 2.0. Typy (`types.ts`)

```ts
type LocalPhoto = {
  uri: string;          // file:// w katalogu aplikacji, zawsze JPEG po obróbce
  width: number;        // po obrocie wg EXIF
  height: number;
  sizeBytes: number;
};

type CaptureResult =
  | { kind: 'ok'; photo: LocalPhoto }
  | { kind: 'cancelled' }
  | { kind: 'permission_denied'; canAskAgain: boolean }
  | { kind: 'error'; code: PhotoErrorCode; message: string };

type PhotoErrorCode =
  | 'no_camera_app'      // brak aplikacji obsługującej ACTION_IMAGE_CAPTURE
  | 'processing_failed'  // dekodowanie lub kodowanie się nie udało (np. brak pamięci)
  | 'storage_failed';    // brak miejsca, błąd zapisu
```

GUI dostaje tylko te typy i pokazuje dla nich własne komunikaty.

### 2.1. Uprawnienia (`permissions.ts`)

**Manifest** (przez plugin `expo-image-picker` w `app.json`):

- `android.permission.CAMERA` z polskim `cameraPermission`.
- **Bez** `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` i `READ_MEDIA_VISUAL_USER_SELECTED` (zablokowane przez `android.blockedPermissions`):
  - galeria idzie przez systemowy Photo Picker, który od Androida 13 (i na starszych przez backport w Google Play Services) nie wymaga uprawnień;
  - Google Play ogranicza `READ_MEDIA_IMAGES` do aplikacji, które naprawdę potrzebują pełnego dostępu do galerii.
- **`READ_EXTERNAL_STORAGE` i `WRITE_EXTERNAL_STORAGE` zostają** (deklaruje je `expo-image-picker`, z `maxSdkVersion=32`, więc na Androidzie 13+ nie istnieją). Na Androidzie 9 i starszym (API < 29) `launchCameraAsync` wymaga `WRITE_EXTERNAL_STORAGE` razem z `CAMERA` (sprawdzone w `ImagePickerModule.kt`, `ensureCameraPermissionsAreGranted`). Zablokowanie go zepsułoby aparat na starszych telefonach. Aplikacja ma `minSdk` 24 (Android 7).
- `RECORD_AUDIO` nie jest potrzebne (tylko zdjęcia). Wyłączone przez `microphonePermission: false` w pluginie i w `blockedPermissions`.
- Scalony manifest można sprawdzić bez budowania: `npx expo config --type introspect`.

**Uwaga do wariantu A:** jeśli aplikacja *deklaruje* `CAMERA` w manifeście, Android wymaga przyznania tego uprawnienia także przed wywołaniem intentu aparatu, bo inaczej rzuca `SecurityException`. Dlatego `takePhoto()` zawsze najpierw woła `ensureCameraPermission()`.

**API:**

```ts
getCameraPermission(): Promise<{ status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean }>
ensureCameraPermission(): Promise<'granted' | 'denied' | 'blocked'>
openAppSettings(): Promise<void>   // Linking.openSettings()
```

- `blocked` oznacza `denied` + `canAskAgain === false`, czyli użytkownik dwa razy odmówił albo zaznaczył „nie pytaj ponownie”. System nie pokaże już okna z prośbą, więc GUI powinno zaproponować przejście do ustawień.
- Po powrocie z ustawień (zdarzenie `AppState` → `active`) GUI ponownie wywołuje `getCameraPermission()`. Moduł niczego nie cache'uje.
- Od Androida 11 cofnięcie uprawnienia w ustawieniach restartuje proces aplikacji. To kolejny powód, żeby stan formularzy i zdjęć był trwały (2.4, 2.6).

### 2.2. Zdjęcie i galeria (`capture.ts`)

```ts
takePhoto(): Promise<CaptureResult>
pickFromGallery(): Promise<CaptureResult>          // pojedyncze zdjęcie
pickManyFromGallery(limit: number): Promise<CaptureResult[]>  // formularze z wieloma zdjęciami
recoverPendingCapture(): Promise<CaptureResult | null>
```

- Wywołanie pickera z tylko obrazami (`mediaTypes` = images), `quality: 1`, bez `allowsEditing` (systemowy crop na Androidzie bywa zawodny) i bez `exif: true` (EXIF i tak wycinamy).
- Wynik pickera od razu przechodzi przez `processImage` (2.3) i `photoStore` (2.4). GUI dostaje tylko gotowy `LocalPhoto`.
- **Ubicie aktywności przez system:** gdy otwarta jest aplikacja aparatu, Android przy braku pamięci może zabić proces naszej aplikacji. Po powrocie JS startuje od zera, a promise z `launchCameraAsync` nigdy się nie rozwiązuje. Rozwiązanie:
  - przy starcie aplikacji (root komponent) wywołać `ImagePicker.getPendingResultAsync()` przez `recoverPendingCapture()`;
  - przed otwarciem aparatu zapisać w trwałej pamięci (SQLite lub AsyncStorage) kontekst, czyli dla czego robione było zdjęcie (np. `{ purpose: 'identify', scanType: 'pcb' }` albo `{ purpose: 'listing_draft', draftId }`), żeby po odzyskaniu wiedzieć, dokąd je przekazać;
  - test: opcja deweloperska Androida „Nie zachowuj aktywności” (*Don't keep activities*).
- Brak aplikacji aparatu (rzadkie, np. niektóre tablety lub emulatory bez kamery): picker rzuca błąd, mapujemy go na `no_camera_app`.
- Widoczność pakietów (Android 11+): intent aparatu wymaga wpisu `<queries>` w manifeście. Plugin `expo-image-picker` go dodaje. Sprawdzić w scalonym manifeście.

### 2.3. Obróbka (`processImage.ts`)

Wejście: URI z pickera (cache aparatu albo `content://` z Photo Pickera). Wyjście: JPEG w katalogu tymczasowym.

Kroki (`expo-image-manipulator`):

1. Dekodowanie z uwzględnieniem orientacji EXIF, czyli obrót trafia w piksele.
2. Skalowanie: dłuższy bok do **1600 px** (stała w `config.ts`, jedna dla AI i `/images`). Mniejszych zdjęć nie powiększamy.
3. Zapis jako JPEG z kompresją **0,85**. Przekodowanie nie przenosi EXIF, więc **znika GPS, model telefonu i data**.
4. Odczyt rozmiaru pliku i porównanie z limitem:
   - AI: `max_image_mb` z `/identification/status`, nie zakładamy na sztywno 10 MB;
   - `/images`: 25 MB.

   Przy 1600 px i jakości 0,85 plik ma kilkaset KB, więc limit jest tylko zabezpieczeniem.

Rzeczy do sprawdzenia na urządzeniach (to nie są założenia, tylko testy):

- **Orientacja:** w Expo SDK 58 manipulator na Androidzie dekoduje przez Glide (`expo-image-loader`, `ImageLoaderService.kt`), który stosuje orientację z EXIF. Mimo to sprawdzić na telefonach: zdjęcie w pionie, w poziomie i do góry nogami, porównanie `width`/`height` i wyglądu oraz ramek `bbox`.
- **Brak EXIF w wyniku:** sprawdzić narzędziem `exiftool` na pliku ściągniętym przez `adb pull`.
- **HEIC z galerii:** wybrać zdjęcie HEIF (np. z telefonu Samsung z włączonym HEIF) i sprawdzić, że wynik jest JPEG.
- **Pamięć:** zdjęcie 50–200 Mpx dekodowane w całości to kilkaset MB RAM. W SDK 58 `ImageManipulator.manipulate(uri, { maxWidth, maxHeight })` zmniejsza obraz już przy dekodowaniu (Glide `centerInside`), więc pełny obraz nie trafia do pamięci. Mimo to sprawdzić na najsłabszym dostępnym telefonie. Błąd mapujemy na `processing_failed`, aplikacja nie może się wysypać.

Obróbka trwa od kilkuset ms do kilku sekund, więc GUI powinno pokazać stan „przygotowuję zdjęcie”. Funkcja jest asynchroniczna i nie blokuje wątku UI.

### 2.4. Przechowywanie (`photoStore.ts`)

Katalogi w prywatnym katalogu aplikacji (`documentDirectory`; nie wymaga uprawnień, znika przy odinstalowaniu):

```text
<documentDirectory>/
├── identification_scans/<uuid>.jpg   # skany AI, trzymane trwale (historia, etap 3)
└── pending_uploads/<uuid>.jpg        # zdjęcia czekające na wysłanie do /images
```

- Po obróbce plik **przenosimy** z cache do właściwego katalogu. Cache (`cacheDirectory`) Android może wyczyścić w każdej chwili.
- Pliki źródłowe z pickera kasujemy po obróbce (zdjęcia z aparatu w cache potrafią mieć po 10–20 MB).
- `cleanupOrphans()` przy starcie aplikacji usuwa pliki, których nie ma w bazie lokalnej (SQLite skanów lub kolejka uploadu) oraz stare pliki tymczasowe.
- Usunięcie skanu z historii przez użytkownika usuwa też plik. Interfejs dla warstwy SQLite: `deletePhoto(uri)`.
- Przed zapisem sprawdzić wolne miejsce (`Paths.availableDiskSpace`). Brak miejsca → `storage_failed`.
- Zdjęć **nie** zapisujemy do publicznej galerii telefonu. Skany AI zgodnie z etapem 3 zostają prywatne. Ewentualny eksport to osobna funkcja, poza zakresem.

### 2.5. Upload (`upload.ts`)

```ts
identify(photo: LocalPhoto, scanType: 'pcb' | 'device', opts?: { signal?: AbortSignal }): Promise<ApiResult<IdentificationResponse>>
uploadImage(photo: LocalPhoto, itemType: 'component' | 'device' | 'listing' | 'instruction', itemId: number): Promise<ApiResult<ImageMeta>>
getIdentificationStatus(): Promise<ApiResult<IdentificationStatus>>
```

**Budowa żądania:**

- `FormData` z plikiem w konwencji React Native:
  ```ts
  form.append('file', { uri: photo.uri, name: 'photo.jpg', type: 'image/jpeg' } as any);
  form.append('scan_type', scanType);
  ```
- **Nie ustawiać ręcznie** nagłówka `Content-Type`. `fetch` sam doda `multipart/form-data; boundary=...`, a ręczny nagłówek bez `boundary` powoduje `422` na backendzie.
- `/images`: nagłówek `X-User` z nickiem bieżącego użytkownika (ze wspólnego klienta API aplikacji, nie z modułu aparatu).
- Bazowy URL: adres serwera wybrany przez użytkownika (ekran „Wybór serwera”), czytany przy każdym wywołaniu, żeby zmiana serwera działała bez restartu.

**Timeouty:** `fetch` w React Native nie ma własnego timeoutu, więc używamy `AbortController`:

- `/identify`: **75 s**, zgodnie z kontraktem;
- `/images`: 30 s;
- `/status`: 5 s (krótki, bo blokuje tylko przycisk „Nowy skan”).

Zewnętrzny `signal` pozwala GUI anulować skan (przycisk „Anuluj”).

**Wynik i błędy:** jeden typ dla GUI, niezależny od formatu backendu.

```ts
type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

type ApiError = {
  kind:
    | 'network'          // brak sieci, DNS, odrzucone połączenie, blokada cleartext
    | 'timeout'
    | 'cancelled'
    | 'too_large'        // 413
    | 'unsupported'      // 415
    | 'validation'       // 422
    | 'rate_limited'     // 429
    | 'ai_disabled'      // 503 ai_disabled
    | 'ai_busy'          // 503 ai_busy
    | 'ai_upstream'      // 502
    | 'ai_timeout'       // 504
    | 'not_found'        // 404 (np. rekord dla /images)
    | 'unauthorized'     // 401 (brak X-User)
    | 'server';          // inne 5xx
  status?: number;
  message?: string;      // gotowy tekst PL z backendu: `message` albo `detail`
  retryAfterSec?: number;// z nagłówka Retry-After (429, 503)
};
```

- Parser błędów najpierw szuka `{error, message}`, potem `{detail}`. Gdy `detail` nie jest stringiem (domyślne `422` FastAPI zwraca listę), używa ogólnego komunikatu.
- `kind` dla `/identify` wynika z pola `error`, nie z samego kodu HTTP, bo `503` ma dwa znaczenia.
- Moduł **nie** ponawia automatycznie zapytań do AI (koszt, rate limit). Zwraca `retryAfterSec`, a GUI decyduje.

**Postęp uploadu (opcjonalnie):** `fetch` nie raportuje postępu. Jeśli GUI chce pasek postępu, można użyć uploadu z `expo-file-system` (wysyła plik bezpośrednio z dysku, z callbackiem postępu) albo `XMLHttpRequest` (`upload.onprogress`). Przy plikach około 300–500 KB to raczej zbędne. Decyzja zależy od GUI.

**Aplikacja w tle:** skan trwa do 60 s. Jeśli użytkownik zminimalizuje aplikację, Android może przerwać połączenie albo wstrzymać JS. Nie walczymy z tym (bez foreground service). Skan kończy się błędem `network`, plik zostaje w `identification_scans/`, a użytkownik ponawia skan z historii (status `pending_upload` z etapu 3).

### 2.6. Kolejka uploadu (`uploadQueue.ts`)

Potrzebna, bo `/api/images` wymaga istniejącego rekordu (0.1, pkt 6) i bo w terenie bywa brak zasięgu.

- Wpis w kolejce: `{ id, localUri, itemType, itemId | null, draftId | null, status: 'waiting_for_item' | 'pending' | 'uploading' | 'failed', attempts, lastError, serverId }`. Przechowywany trwale: tabela w lokalnym SQLite (ta sama baza co w etapie 3) albo, na start, AsyncStorage.
- Przepływ „nowy komponent ze zdjęciami”:
  1. W formularzu zdjęcia trafiają do kolejki z `draftId` i statusem `waiting_for_item`.
  2. GUI wysyła `POST /components` i dostaje `id`.
  3. `attachToItem(draftId, 'component', id)` zmienia status na `pending`.
  4. `flush()` wysyła zdjęcia po kolei. Po `201` kasuje plik lokalny i wpis.
- `flush()` uruchamiany:
  - po `attachToItem`,
  - przy starcie aplikacji,
  - przy powrocie sieci (`@react-native-community/netinfo`).
- Błędy:
  - `413`/`415`/`404`/`422` → `failed` bez ponawiania, z komunikatem dla GUI;
  - `network`/`timeout`/`5xx` → ponowienie przy następnym `flush()`, maksymalnie kilka prób.
- Porzucony szkic (formularz zamknięty bez zapisu): `discardDraft(draftId)` usuwa wpisy i pliki. `cleanupOrphans()` sprząta wpisy `waiting_for_item` starsze niż np. 7 dni.
- Kolejka **nie** obejmuje skanów AI. Skan AI ma własny status w SQLite skanów (etap 3), bo wynik musi wrócić do konkretnego ekranu.

---

## 3. Sieć i konfiguracja Androida

### 3.1. HTTP bez TLS (cleartext)

Android od API 28 domyślnie blokuje ruch HTTP bez TLS. Serwery community (`PLAN.md`: self-hosting przez Docker Compose) będą zwykle pod adresem `http://192.168.x.x:8000` bez certyfikatu. Bez zmiany konfiguracji **każde** zapytanie skończy się błędem sieci, a w JS wygląda to jak brak internetu.

- Ustawić `usesCleartextTraffic: true` przez `expo-build-properties` (`android.usesCleartextTraffic`).
- Adres jest wpisywany przez użytkownika, więc nie da się zawęzić wyjątku do konkretnej domeny w `network_security_config`. Zostaje globalne zezwolenie.
- Konsekwencja do zapisania w dokumentacji: zdjęcia i nick (`X-User`) idą po LAN otwartym tekstem. Akceptowalne, bo `API.md` i tak mówi, że serwer bez logowania nie powinien być publiczny. Gdy dojdzie logowanie, zespół powinien wrócić do tematu HTTPS. [do decyzji, poza tym zadaniem]

### 3.2. Testy z telefonem na lokalnym backendzie

- Fizyczny telefon w tej samej sieci Wi-Fi co komputer. Adres: IP komputera w LAN, nie `localhost`.
- Emulator Androida: komputer jest pod `10.0.2.2`.
- `docker-compose.yml` publikuje `8000` na wszystkich interfejsach. Sprawdzić firewall hosta (`ufw`), żeby port był osiągalny z Wi-Fi.
- Przekierowanie przez USB jako alternatywa: `adb reverse tcp:8000 tcp:8000`, wtedy na telefonie działa `http://localhost:8000`.
- CORS nie dotyczy aplikacji natywnej (backend go nie konfiguruje i nie musi).

### 3.3. `app.json`: podsumowanie

```jsonc
{
  "expo": {
    "android": {
      "package": "<do ustalenia>",
      "permissions": ["android.permission.CAMERA"],
      "blockedPermissions": [
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.RECORD_AUDIO"
      ]
    },
    "plugins": [
      ["expo-image-picker", {
        "cameraPermission": "Aplikacja potrzebuje aparatu, żeby fotografować płytki i elektrośmieci.",
        "microphonePermission": false
      }],
      ["expo-build-properties", { "android": { "usesCleartextTraffic": true } }]
    ]
  }
}
```

Stan faktyczny jest w `mobile/app.json`. `android.package` nie jest jeszcze ustawiony: [do decyzji] przed pierwszym `npx expo run:android`.

---

## 4. Kolejność prac

Każdy krok kończy się działającym stanem na fizycznym telefonie. Roboczy ekran testowy (przycisk + `<Image>` + `console.log`) służy tylko do sprawdzenia i nie jest częścią GUI.

| # | Krok | Wynik | Zależności |
|---|---|---|---|
| 1 | Szkielet projektu Expo w `mobile/`, dev build na telefonie | aplikacja startuje z dev buildu | decyzja 1.1 |
| 2 | `app.json`: uprawnienia, `blockedPermissions`, cleartext; kontrola scalonego manifestu | manifest bez uprawnień do mediów | 1 |
| 3 | `permissions.ts` | przyznanie, odmowa, blokada i powrót z ustawień działają | 2 |
| 4 | `capture.ts`: `takePhoto`, `pickFromGallery` | zdjęcie z aparatu i z galerii jako plik | 3 |
| 5 | `processImage.ts` + testy orientacji, EXIF, HEIC i pamięci (2.3) | JPEG ≤ 1600 px, bez EXIF, poprawna orientacja | 4 |
| 6 | `photoStore.ts`: katalogi, przenoszenie, sprzątanie | pliki w `documentDirectory`, cache czysty | 5 |
| 7 | `recoverPendingCapture` + zapis kontekstu | zdjęcie przeżywa „Nie zachowuj aktywności” | 4, 6 |
| 8 | `upload.ts`: `getIdentificationStatus`, `identify` | wynik z backendu po HTTP w LAN; wszystkie kody błędów zmapowane | 6 |
| 9 | Sprawdzenie zgodności `bbox`: ramki z odpowiedzi narysowane roboczo na zdjęciu w pionie i w poziomie | ramki trafiają w elementy | 8 |
| 10 | `upload.ts`: `uploadImage` | zdjęcie widoczne pod `GET /api/images/{id}` | merge FARTEK-API do brancha z aplikacją |
| 11 | `uploadQueue.ts` | przepływ szkic → rekord → zdjęcia; ponowienie po powrocie sieci | 10, lokalny SQLite (etap 3) lub AsyncStorage |
| 12 | Opcjonalnie wariant B (vision-camera) | tylko jeśli tak zdecyduje zespół (1.2) | 6 |

Kroki 1–9 dają działający skan AI z telefonu. Kroki 10–11 dają zdjęcia w formularzach katalogu, ogłoszeń i instrukcji.

---

## 5. Testy

### 5.1. Automatyczne (Jest, mocki modułów Expo)

- `upload.ts`:
  - mapowanie wszystkich kodów z `docs/vlm/api_contract.md`, w tym oba `503`;
  - format `{detail}` z `/images`, także gdy `detail` jest listą;
  - odczyt `Retry-After`;
  - timeout i anulowanie przez `AbortController`;
  - brak nagłówka `Content-Type` w żądaniu multipart.
- `processImage.ts`: wyliczanie docelowych wymiarów (pion, poziom, kwadrat, zdjęcie mniejsze niż 1600 px).
- `uploadQueue.ts`: przejścia stanów, porzucenie szkicu, które błędy są ponawiane, a które nie.
- `permissions.ts`: mapowanie `granted` / `denied` / `canAskAgain` na `granted` / `denied` / `blocked`.

### 5.2. Ręczne na urządzeniach

Minimum: jeden telefon z Androidem 10–12 i jeden z Androidem 13+. Najlepiej też jeden słaby (2–3 GB RAM) i jeden z aparatem 50 Mpx lub więcej.

| Scenariusz | Oczekiwane |
|---|---|
| Pierwsze zdjęcie, zgoda na aparat | zdjęcie trafia do wyniku |
| Odmowa, druga odmowa | `denied`, potem `blocked`; `openAppSettings()` otwiera ustawienia aplikacji |
| Cofnięcie uprawnienia w ustawieniach podczas działania aplikacji | po restarcie procesu aplikacja startuje poprawnie, kolejka i pliki są nienaruszone |
| Anulowanie w aparacie i w galerii | `cancelled`, bez plików-śmieci |
| Zdjęcie w pionie i w poziomie → `/identify` | `bbox` trafia w elementy |
| Zdjęcie HEIC z galerii | wysyłany JPEG, brak `415` |
| Zdjęcie 50+ Mpx | brak crasha; plik ≤ 1600 px |
| `adb pull` wysłanego pliku + `exiftool` | brak GPS i innych tagów EXIF |
| „Nie zachowuj aktywności” + zdjęcie | zdjęcie odzyskane i przekazane do właściwego miejsca |
| Serwer `http://<IP LAN>:8000` | połączenie działa (cleartext) |
| Wyłączony VLM (`IDENTIFICATION_ENABLED=false`) | `status.enabled=false`, `identify` → `ai_disabled` |
| Wyłączony Wi-Fi podczas skanu | `network`, plik zostaje, ponowienie działa |
| Szkic komponentu ze zdjęciami bez sieci | zdjęcia w kolejce; wysłane po utworzeniu rekordu i powrocie sieci |

---

## 6. Kryteria ukończenia

- [ ] Zdjęcie z aparatu i z galerii działa na Androidzie 10–12 i 13+, a manifest nie zawiera uprawnień do mediów.
- [ ] Odmowa i blokada uprawnienia do aparatu są obsłużone i zwracane jako stany dla GUI.
- [ ] Wysyłany plik to JPEG o dłuższym boku ≤ 1600 px, bez EXIF i GPS, z orientacją zgodną z `bbox` z backendu.
- [ ] `/identify` i `/images` działają z telefonu na serwer `http://` w LAN. Każdy kod błędu z obu endpointów ma swój `ApiError.kind`.
- [ ] Zdjęcie nie ginie po ubiciu aplikacji przez system, przy braku sieci ani przy dodawaniu zdjęć do jeszcze nieutworzonego rekordu.
- [ ] Testy z 5.1 przechodzą; scenariusze z 5.2 sprawdzone i opisane w PR.

---

## 7. Ryzyka

| Ryzyko | Skutek | Co robimy |
|---|---|---|
| Nieostre zdjęcia małych układów SMD z aparatu systemowego | VLM nie odczyta oznaczeń | testy w kroku 9; w razie potrzeby wariant B (latarka, tap-to-focus) |
| Różnice w aplikacjach aparatu u producentów (Xiaomi, Samsung, Huawei) | nietypowe URI, utracony wynik, orientacja | testy na kilku telefonach; `getPendingResultAsync`; obróbka niezależna od źródła |
| Brak pamięci przy bardzo dużych zdjęciach | crash | test na słabym telefonie; błąd `processing_failed` zamiast crasha |
| Zmiany API bibliotek Expo między wersjami SDK | kod z przykładów się nie kompiluje | wersje z `npx expo install`, dokumentacja dla konkretnej wersji SDK |
| Rozbieżność etap 3 (polling) a backend (synchroniczny) | podwójna praca po stronie GUI | wyjaśnić w zespole (0.2) przed pracą nad ekranami |
| Cleartext + `X-User` w LAN | podsłuch w sieci lokalnej | znane ograniczenie wersji bez logowania; temat HTTPS przy logowaniu |

---

## 8. Stan implementacji (grudzień 2026)

Projekt: `mobile/`, Expo SDK 58 (React Native 0.88, TypeScript 6), szablon `blank-typescript`, bez nawigacji (to decyzja frontendu).

| Plik | Zawartość |
|---|---|
| `mobile/src/modules/camera/config.ts` | stałe (1600 px, JPEG 0,85, limity, timeouty) i `configureCamera({ getBaseUrl, getUsername })` |
| `mobile/src/modules/camera/types.ts` | kontrakt z GUI: `LocalPhoto`, `CaptureResult`, `ApiResult`/`ApiError`, typy odpowiedzi API, `QueueEntry` |
| `mobile/src/modules/camera/permissions.ts` | `getCameraPermission`, `ensureCameraPermission` (`granted`/`denied`/`blocked`), `openAppSettings` |
| `mobile/src/modules/camera/capture.ts` | `takePhoto`, `pickFromGallery`, `pickManyFromGallery`, `recoverPendingCapture` (kontekst w AsyncStorage) |
| `mobile/src/modules/camera/processImage.ts` | dekodowanie z limitem 1600×1600, JPEG bez EXIF |
| `mobile/src/modules/camera/photoStore.ts` | katalogi `identification_scans/` i `pending_uploads/`, sprzątanie, kontrola wolnego miejsca |
| `mobile/src/modules/camera/upload.ts` | `getIdentificationStatus`, `identify`, `uploadImage`; mapowanie obu formatów błędów |
| `mobile/src/modules/camera/uploadQueue.ts` | kolejka `/api/images` (AsyncStorage), szkice, ponowienia, `startUploadQueue` z NetInfo |
| `mobile/src/modules/camera/index.ts` | publiczne API modułu z przykładem użycia |
| `mobile/src/dev/CameraDebugScreen.tsx` | **roboczy** ekran testowy, podpięty w `App.tsx`; do zastąpienia przez GUI |

Poza modułem aparatu (punkty 3–6 z listy „co bez frontendu”):

| Plik | Zawartość |
|---|---|
| `mobile/src/modules/camera/hooks/useCameraPermission.ts` | stan uprawnienia, odświeżany po powrocie z ustawień |
| `mobile/src/modules/identification/storage/identificationDb.ts` | SQLite historii skanów (`identification.db`, migracje przez `PRAGMA user_version`), repozytorium |
| `mobile/src/modules/identification/scanService.ts` | `captureAndScan`, `scanPhoto`, `sendScan` (ponowienie), `resumeRecoveredCapture`, `deleteScan`, `startIdentificationStorage` |
| `mobile/src/modules/identification/hooks/` | `useIdentificationStatus`, `useIdentificationScan`, `useScanHistory` |
| `mobile/src/modules/identification/overlayGeometry.ts` | `containRect`, `bboxToViewRect`, `hitTest` dla `ScanImageOverlay` |
| `mobile/src/modules/docs/openDocUrl.ts` | linki do dokumentacji w Custom Tabs, tylko http(s), zapas: `Linking.openURL` |

Odstępstwa schematu SQLite od `ai_docks/etap_3_frontend_rn.md` (bo backend jest synchroniczny i nie ma endpointów review/confirm):
- brak `remote_scan_id`, `remote_detection_id`, `review_status`, `confirmed_component_id`;
- statusy `pending_upload` → `processing` → `completed` | `failed`, bez `queued`;
- kolumny wykryć nazwane jak pola API (`category`, `part_number`, `doc_url`, `doc_source`, ...) plus `position` (numer `#1`, `#2` w GUI);
- urządzenie z `known_components` zapisane jako `device_json`.

Skan trafia do bazy jako `pending_upload` przed wysłaniem, więc brak sieci czy zamknięcie aplikacji nie gubi go.

Kontrola jakości: `npm run typecheck`, `npm run lint`, `npm test` (84 testy; repozytorium SQLite testowane na prawdziwym SQLite przez `node:sqlite`), `npx expo-doctor` (20/20). Hooki React nie mają testów jednostkowych (brak biblioteki do testów hooków); ich logika siedzi w testowanych funkcjach.

Nie zrobione: testy na urządzeniach z sekcji 5.2 (emulator S21: osobny agent; prawdziwy S21: HEIC, 64 Mpx, aplikacja aparatu Samsunga), `android.package`, wspólny klient API (moduł dostaje adres i nick przez `configureCamera`), przeniesienie kolejki uploadu z AsyncStorage do SQLite.

Uruchomienie na telefonie (dev build, nie Expo Go): Android SDK + `adb`, telefon z debugowaniem USB, potem w `mobile/`: `npx expo run:android`.

