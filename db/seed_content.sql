-- Instrukcje do craftowania, nazwy handlowe urządzeń i pierwsze przeliczenie median cen.
-- Uruchamiane ręcznie po seed.sql, seed2.sql i seed_users.sql.

SET NAMES utf8mb4;
START TRANSACTION;

SET @bf = (SELECT id FROM users WHERE username = 'mrrooby');
SET @ki = (SELECT id FROM users WHERE username = 'salaan');
SET @ka = (SELECT id FROM users WHERE username = 'harry');
SET @kw = (SELECT id FROM users WHERE username = 'samara_morgaan');
SET @rc = (SELECT id FROM users WHERE username = 'awrness');
SET @ap = (SELECT id FROM users WHERE username = 'arcy_morderca');

-- ---------------------------------------------------------------------------
-- Instrukcje
-- ---------------------------------------------------------------------------
INSERT INTO instructions (title, content, author_id) VALUES
('Migacz LED na NE555',
'## Co potrzebujesz
- NE555
- rezystory 1 kΩ i 10 kΩ, rezystor 330 Ω do diody
- kondensator elektrolityczny 100 µF i ceramiczny 10 nF
- dioda LED, zasilanie 5–9 V

## Kroki
1. Połącz NE555 w trybie astabilnym: R1 = 1 kΩ między VCC a pinem 7, R2 = 10 kΩ między pinami 7 i 6.
2. Zewrzyj piny 2 i 6, między nie a masę wlutuj kondensator 100 µF.
3. Pin 5 przez 10 nF do masy, pin 4 do VCC.
4. Wyjście (pin 3) przez 330 Ω do anody LED, katoda do masy.

Częstotliwość: f = 1,44 / ((R1 + 2·R2)·C) ≈ 0,7 Hz.', @bf),

('Wzmacniacz audio z TDA2030A z głośników komputerowych',
'## Co potrzebujesz
- TDA2030A (często w aktywnych głośnikach komputerowych)
- 2 diody 1N4007 (zabezpieczenie wyjścia)
- radiator, zasilacz 12–24 V
- rezystory i kondensatory według noty katalogowej (układ z pojedynczym zasilaniem)

## Kroki
1. Wylutuj TDA2030A razem z radiatorem.
2. Zbuduj układ aplikacyjny z pojedynczym zasilaniem z noty katalogowej ST.
3. Diody 1N4007 wlutuj między wyjście a szyny zasilania (katoda do +V, anoda do masy).
4. Bez radiatora układ szybko się przegrzeje, nie pomijaj go.', @rc),

('Regulowany zasilacz laboratoryjny na LM317',
'## Co potrzebujesz
- LM317 z radiatorem
- rezystor 240 Ω, potencjometr 5 kΩ
- dioda 1N4007
- kondensatory 0,1 µF na wejściu i 1 µF na wyjściu
- zasilacz 24–30 V (np. stary zasilacz od laptopa)

## Kroki
1. Rezystor 240 Ω między wyjściem a nóżką ADJ.
2. Potencjometr 5 kΩ między ADJ a masą.
3. Dioda 1N4007 z wyjścia na wejście (zaporowo) chroni układ przy rozładowaniu kondensatorów.
4. Napięcie wyjściowe: Vout = 1,25 V · (1 + R2 / R1), czyli od 1,25 V do ok. 27 V.', @ka),

('Ładowarka ogniwa 18650 z modułów powerbanka',
'## Co potrzebujesz
- TP4056 (ładowarka)
- DW01A z podwójnym MOSFET-em (zabezpieczenie ogniwa)
- ogniwo 18650 odzyskane z baterii laptopa
- gniazdo USB

## Kroki
1. Zmierz napięcie ogniwa. Poniżej 2,5 V nie ładuj, ogniwo może być uszkodzone.
2. Podłącz ogniwo do wyjścia B+/B- układu z DW01A.
3. Prąd ładowania TP4056 ustawia rezystor RPROG (1,2 kΩ = 1 A).
4. Ładuj na niepalnym podłożu i nie zostawiaj bez nadzoru.', @kw),

('Mały wzmacniacz na LM386',
'## Co potrzebujesz
- LM386
- kondensatory 10 µF, 250 µF, 0,05 µF, rezystor 10 Ω
- głośnik 8 Ω, zasilanie 6–9 V

## Kroki
1. Wejście sygnału na pin 3, pin 2 do masy.
2. Wyjście (pin 5) przez 250 µF do głośnika.
3. Z wyjścia do masy szeregowo 10 Ω i 0,05 µF (filtr Zobela).
4. Domyślne wzmocnienie to 20. Kondensator 10 µF między pinami 1 i 8 zwiększa je do 200.', @ki),

('Przester gitarowy w stylu Tube Screamera',
'## Co potrzebujesz
- NJM4558 (lub inny podwójny wzmacniacz operacyjny)
- 2 diody 1N4148
- potencjometry DRIVE 500 kΩ, TONE 20 kΩ, LEVEL 100 kΩ
- zasilanie 9 V

## Kroki
1. Pierwszy wzmacniacz operacyjny jako nieodwracający, diody 1N4148 przeciwsobnie w pętli sprzężenia zwrotnego.
2. DRIVE w pętli sprzężenia ustawia wzmocnienie.
3. Drugi wzmacniacz jako aktywna sekcja barwy (TONE).
4. Wzorcowy schemat i analiza: electrosmash.com, Tube Screamer.', @rc),

('Echo (delay) na PT2399',
'## Co potrzebujesz
- PT2399
- TL072 do buforów wejściowego i wyjściowego
- L7805 (PT2399 wymaga 5 V)
- potencjometr 50 kΩ do czasu opóźnienia
- zasilanie 9 V

## Kroki
1. Zasil PT2399 z L7805, TL072 bezpośrednio z 9 V.
2. Bufor wejściowy na połowie TL072, potem PT2399 według noty katalogowej.
3. Potencjometr na pinie 6 PT2399 reguluje czas opóźnienia.
4. Mieszaj sygnał czysty z opóźnionym na drugiej połowie TL072.', @ki),

('Wzmacniacz słuchawkowy CMoy',
'## Co potrzebujesz
- NE5532 lub OPA2132
- 2 baterie 9 V albo jedna z dzielnikiem na wirtualną masę
- potencjometr stereo 10 kΩ
- gniazda jack 3,5 mm

## Kroki
1. Każdy kanał to wzmacniacz nieodwracający, wzmocnienie ok. 3–5 (np. 1 kΩ i 3,3 kΩ).
2. Potencjometr głośności przed wejściem.
3. Wirtualna masa z dzielnika 2× 4,7 kΩ z kondensatorami.
4. Pełny schemat: tangentsoft.com, CMoy.', @ap),

('Stacja pogodowa Wi-Fi na ESP32',
'## Co potrzebujesz
- ESP32 (np. z rozebranego gadżetu smart)
- BME280 (temperatura, wilgotność, ciśnienie)
- AMS1117-3.3, jeśli zasilasz z 5 V

## Kroki
1. Zasil ESP32 i BME280 z 3,3 V.
2. BME280 przez I2C: SDA do GPIO21, SCL do GPIO22.
3. Wgraj firmware (np. ESPHome) i odczytuj dane przez Wi-Fi.', @bf),

('Makropad USB na RP2040',
'## Co potrzebujesz
- RP2040 z pamięcią W25Q16JV (np. z rozebranej myszy lub klawiatury)
- przełączniki klawiszy
- zasilanie z USB

## Kroki
1. Najprościej użyć gotowej płytki z RP2040 i pamięcią Flash.
2. Każdy klawisz między GPIO a masą (wewnętrzny pull-up).
3. Wgraj QMK albo CircuitPython z biblioteką HID.', @ka),

('Zegar z wyświetlaczem LED na ATmega328P',
'## Co potrzebujesz
- ATmega328P
- DS3231 (zegar RTC)
- MAX7219 z wyświetlaczem 7-segmentowym
- L7805 lub zasilanie 5 V z USB

## Kroki
1. DS3231 przez I2C (A4 = SDA, A5 = SCL).
2. MAX7219 przez SPI (DIN, CLK, CS na dowolnych pinach).
3. Wgraj program z Arduino IDE odczytujący czas z DS3231 i wyświetlający go przez MAX7219.', @ap);

INSERT INTO instruction_components (instruction_id, component_id, quantity)
SELECT i.id, c.id, x.qty
FROM (
    SELECT 'Migacz LED na NE555' t, 'NE555' pn, 1 qty UNION ALL
    SELECT 'Wzmacniacz audio z TDA2030A z głośników komputerowych', 'TDA2030A', 1 UNION ALL
    SELECT 'Wzmacniacz audio z TDA2030A z głośników komputerowych', '1N4007', 2 UNION ALL
    SELECT 'Regulowany zasilacz laboratoryjny na LM317', 'LM317', 1 UNION ALL
    SELECT 'Regulowany zasilacz laboratoryjny na LM317', '1N4007', 1 UNION ALL
    SELECT 'Ładowarka ogniwa 18650 z modułów powerbanka', 'TP4056', 1 UNION ALL
    SELECT 'Ładowarka ogniwa 18650 z modułów powerbanka', 'DW01A', 1 UNION ALL
    SELECT 'Mały wzmacniacz na LM386', 'LM386', 1 UNION ALL
    SELECT 'Przester gitarowy w stylu Tube Screamera', 'NJM4558', 1 UNION ALL
    SELECT 'Przester gitarowy w stylu Tube Screamera', '1N4148', 2 UNION ALL
    SELECT 'Echo (delay) na PT2399', 'PT2399', 1 UNION ALL
    SELECT 'Echo (delay) na PT2399', 'TL072', 1 UNION ALL
    SELECT 'Echo (delay) na PT2399', 'L7805', 1 UNION ALL
    SELECT 'Wzmacniacz słuchawkowy CMoy', 'NE5532', 1 UNION ALL
    SELECT 'Stacja pogodowa Wi-Fi na ESP32', 'ESP32', 1 UNION ALL
    SELECT 'Stacja pogodowa Wi-Fi na ESP32', 'BME280', 1 UNION ALL
    SELECT 'Stacja pogodowa Wi-Fi na ESP32', 'AMS1117-3.3', 1 UNION ALL
    SELECT 'Makropad USB na RP2040', 'RP2040', 1 UNION ALL
    SELECT 'Makropad USB na RP2040', 'W25Q16JV', 1 UNION ALL
    SELECT 'Zegar z wyświetlaczem LED na ATmega328P', 'ATmega328P', 1 UNION ALL
    SELECT 'Zegar z wyświetlaczem LED na ATmega328P', 'DS3231', 1 UNION ALL
    SELECT 'Zegar z wyświetlaczem LED na ATmega328P', 'MAX7219', 1 UNION ALL
    SELECT 'Zegar z wyświetlaczem LED na ATmega328P', 'L7805', 1
) x
JOIN instructions i ON i.title = x.t
JOIN components c ON c.part_number = x.pn;

-- Punkty za instrukcje
INSERT INTO point_events (user_id, action, ref_id, points)
SELECT author_id, 'instruction_added', id, 20 FROM instructions;

UPDATE users u
SET points = (SELECT COALESCE(SUM(p.points), 0) FROM point_events p WHERE p.user_id = u.id);

-- ---------------------------------------------------------------------------
-- Nazwy handlowe urządzeń (tylko oficjalne nazwy producentów)
-- ---------------------------------------------------------------------------
INSERT INTO device_trade_names (device_id, trade_name)
SELECT d.id, x.tn
FROM (
    SELECT 'TP-Link' mf, 'Archer C7 v2' model, 'AC1750 Wireless Dual Band Gigabit Router' tn UNION ALL
    SELECT 'TP-Link', 'TL-WR841N v9', '300Mbps Wireless N Router' UNION ALL
    SELECT 'Linksys', 'WRT54GL v1.1', 'Wireless-G Broadband Router' UNION ALL
    SELECT 'Raspberry Pi', '4 Model B', 'Raspberry Pi 4' UNION ALL
    SELECT 'Raspberry Pi', '4 Model B', 'RPi 4B' UNION ALL
    SELECT 'Arduino', 'UNO R3', 'Arduino Uno' UNION ALL
    SELECT 'TP-Link', 'Archer C7 v2', 'Archer C7' UNION ALL
    SELECT 'TP-Link', 'TL-WR841N v9', 'TL-WR841N' UNION ALL
    SELECT 'PINE64', 'Pinecil V1', 'Pinecil' UNION ALL
    SELECT 'Korg', 'monotron', 'Analogue Ribbon Synthesizer'
) x
JOIN devices d ON d.manufacturer = x.mf AND d.model = x.model;

-- ---------------------------------------------------------------------------
-- Pierwsze przeliczenie median cen (później robi to backend okresowo)
-- ---------------------------------------------------------------------------
INSERT INTO price_stats (item_type, item_id, period, median_price, sales_count)
SELECT 'component', component_id, p.period,
       MAX(med), COUNT(*)
FROM (
    SELECT l.component_id, per.period,
           MEDIAN(l.sold_price) OVER (PARTITION BY l.component_id, per.period) AS med
    FROM listings l
    JOIN (SELECT 'week' period, 7 days UNION ALL SELECT 'month', 30 UNION ALL SELECT 'all', 100000) per
      ON l.sold_at >= NOW() - INTERVAL per.days DAY
    WHERE l.sold_at IS NOT NULL AND l.component_id IS NOT NULL
) p
GROUP BY component_id, p.period;

INSERT INTO price_stats (item_type, item_id, period, median_price, sales_count)
SELECT 'device', device_id, p.period,
       MAX(med), COUNT(*)
FROM (
    SELECT l.device_id, per.period,
           MEDIAN(l.sold_price) OVER (PARTITION BY l.device_id, per.period) AS med
    FROM listings l
    JOIN (SELECT 'week' period, 7 days UNION ALL SELECT 'month', 30 UNION ALL SELECT 'all', 100000) per
      ON l.sold_at >= NOW() - INTERVAL per.days DAY
    WHERE l.sold_at IS NOT NULL AND l.device_id IS NOT NULL
) p
GROUP BY device_id, p.period;

COMMIT;
