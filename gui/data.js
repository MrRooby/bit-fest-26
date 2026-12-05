/*
 * Dane szkicu: prawdziwe rekordy z bazy deweloperskiej (seedy z db/), zapisane na sztywno.
 * Szkic nie łączy się z API; zdjęcia urządzeń z Wikimedia Commons z atrybucją.
 */
window.BIMITY = {
  server: { name: 'Bimity', host: '127.0.0.1:8000', online: true },

  me: {
    name: 'Bartosz Faruga',
    nick: 'mrrooby',
    level: 1,
    points: 67,
  },

  stats: { components: 217, devices: 50, instructions: 11, listings: 7, users: 6, inventory: 25 },

  // Miasta do pola „gdzie” (odległości liczone od wybranego).
  cities: {
    'Kraków': [50.0614, 19.9366],
    'Katowice': [50.2649, 19.0238],
    'Warszawa': [52.2297, 21.0122],
    'Wrocław': [51.1079, 17.0385],
    'Gdańsk': [54.352, 18.6466],
    'Szczecin': [53.4285, 14.5528],
  },

  photos: {
    51: { device: 'Framework Laptop 13', author: 'Ogidya', license: 'CC BY 4.0' },
    52: { device: 'PINE64 Pinecil V1', author: '4300streetcar', license: 'CC BY 4.0' },
    53: { device: 'PINE64 Pinebook Pro', author: 'Luke', license: 'CC0' },
    54: { device: 'PINE64 PinePhone', author: 'ICCCC', license: 'CC0' },
    55: { device: 'PINE64 PinePhone Pro', author: 'MartijnBraam', license: 'CC BY-SA 4.0' },
    56: { device: 'Flipper Zero', author: 'Turbospok', license: 'CC BY-SA 4.0' },
    57: { device: 'Raspberry Pi 4 Model B', author: 'Laserlicht', license: 'CC BY-SA 4.0' },
    58: { device: 'Arduino UNO R3', author: 'SparkFun Electronics', license: 'CC BY 2.0' },
    59: { device: 'PINE64 PineTime', author: 'Unnerving duck', license: 'CC0' },
    60: { device: 'Fairphone 4', author: 'Phairphone, linuxgamingalchemy', license: 'CC BY-SA 2.5' },
    61: { device: 'Fairphone 5', author: 'S03311251', license: 'CC BY 4.0' },
    62: { device: 'Purism Librem 5', author: 'Purism', license: 'CC BY-SA 4.0' },
    63: { device: 'CZ.NIC Turris Omnia', author: 'Tom Brossman', license: 'CC0' },
    64: { device: 'TP-Link TL-WR841N v9', author: 'Raimond Spekking', license: 'CC BY-SA 4.0' },
    65: { device: 'GL.iNet GL-AR150', author: 'L3u', license: 'CC0' },
    66: { device: 'Linksys WRT54GL', author: 'Raimond Spekking', license: 'CC BY-SA 4.0' },
    67: { device: 'PINE64 PineNote', author: 'Romain de Laage', license: 'CC BY-SA 4.0' },
    68: { device: 'System76 Launch Lite', author: 'System76', license: 'CC BY-SA 4.0' },
    69: { device: 'Ibanez Tube Screamer TS808', author: 'Guitar Chalk', license: 'CC BY 2.0' },
    70: { device: 'Korg monotron', author: 'Josh Semans', license: 'CC BY 2.0' },
    71: { device: 'Korg monotron DELAY', author: 'Jupiter80', license: 'CC BY-SA 3.0 de' },
    72: { device: 'Korg monotron DUO', author: 'CyllanWednesday', license: 'CC BY-SA 4.0' },
  },

  slides: [
    { photo: 57, kicker: 'Odzysk', title: 'Każda płytka ma drugie życie.', stat: ['217', 'komponentów w katalogu'] },
    { photo: 70, kicker: 'Warsztat', title: 'Rozbierz. Odzyskaj. Zbuduj.', stat: ['11', 'instrukcji od społeczności'] },
    { photo: null, kicker: 'Sieć Bimity', title: 'Stan sieci', network: true },
    { photo: 56, kicker: 'Market', title: 'Nie wyrzucaj. Wystaw.', stat: ['7', 'aktywnych ogłoszeń'] },
    { photo: 60, kicker: 'Naprawa', title: 'Naprawa to też recykling.', stat: ['50', 'urządzeń z dokumentacją'] },
  ],

  listings: [
    { id: 1, device: 14, type: 'sell', title: 'Fairphone 4 – uszkodzony', price: 450, user: 'samara_morgaan', at: [54.35203, 18.64664], photo: 60, item: 'Fairphone 4' },
    { id: 4, device: 19, type: 'give', title: 'Oddam routery TP-Link', price: 0, user: 'mrrooby', at: [50.06465, 19.94498], photo: 64, item: 'TP-Link TL-WR841N v9' },
    { id: 2, device: 38, type: 'seek', title: 'Szukam Tube Screamera do naprawy', price: null, user: 'awrness', at: [50.2649, 19.0238], photo: 69, item: 'Ibanez Tube Screamer TS808' },
    { id: 10, pn: 'TP4056', type: 'give', title: 'Oddam moduły TP4056', price: 0, user: 'samara_morgaan', at: [54.347, 18.65], photo: null, item: 'TP4056' },
    { id: 6, pn: 'PT2399', type: 'seek', title: 'Szukam PT2399', price: null, user: 'salaan', at: [52.22968, 21.01223], photo: null, item: 'PT2399' },
    { id: 7, pn: 'RP2040', type: 'trade', title: 'Wymienię RP2040 na ATmega32U4', price: null, user: 'harry', at: [51.10788, 17.03854], photo: null, item: 'RP2040' },
    { id: 13, pn: 'STM32F103C8T6', type: 'trade', title: 'Wymienię STM32F103 na ESP32', price: null, user: 'arcy_morderca', at: [53.43, 14.55], photo: null, item: 'STM32F103' },
  ],

  inventory: [
    { kind: 'device', device: 19, name: 'TP-Link TL-WR841N v9', category: 'router', qty: 2, public: true, faults: 0, photo: 64 },
    { kind: 'device', device: 4, name: 'PINE64 Pinecil V2', category: 'lutownica', qty: 1, public: true, faults: 0, photo: null },
    { kind: 'component', name: 'NE555', sub: 'Timer 555', category: 'układ scalony', qty: 10, public: true, faults: 0 },
    { kind: 'component', name: 'LM317', sub: 'Regulowany stabilizator napięcia', category: 'zasilanie', qty: 4, public: true, faults: 0 },
    { kind: 'component', name: 'ESP32', sub: 'SoC Wi-Fi + Bluetooth', category: 'moduł radiowy', qty: 3, public: true, faults: 0 },
  ],

  // Wymagane komponenty instrukcji; `have` liczone z inventory powyżej.
  instructions: [
    { id: 9, title: 'Stacja pogodowa Wi-Fi na ESP32', author: 'mrrooby', parts: ['ESP32', 'AMS1117-3.3', 'BME280'] },
    { id: 1, title: 'Migacz LED na NE555', author: 'mrrooby', parts: ['NE555'] },
    { id: 3, title: 'Regulowany zasilacz laboratoryjny na LM317', author: 'harry', parts: ['LM317', '1N4007'] },
    { id: 10, title: 'Makropad USB na RP2040', author: 'harry', parts: ['RP2040', 'W25Q16JV'] },
    { id: 8, title: 'Wzmacniacz słuchawkowy CMoy', author: 'arcy_morderca', parts: ['NE5532'] },
    { id: 11, title: 'Zegar z wyświetlaczem LED na ATmega328P', author: 'arcy_morderca', parts: ['ATmega328P', 'L7805', 'MAX7219', 'DS3231'] },
    { id: 2, title: 'Wzmacniacz audio z TDA2030A z głośników komputerowych', author: 'awrness', parts: ['1N4007', 'TDA2030A'] },
    { id: 6, title: 'Przester gitarowy w stylu Tube Screamera', author: 'awrness', parts: ['1N4148', 'NJM4558'] },
    { id: 5, title: 'Mały wzmacniacz na LM386', author: 'salaan', parts: ['LM386'] },
    { id: 7, title: 'Echo (delay) na PT2399', author: 'salaan', parts: ['TL072', 'L7805', 'PT2399'] },
    { id: 4, title: 'Ładowarka ogniwa 18650 z modułów powerbanka', author: 'samara_morgaan', parts: ['TP4056', 'DW01A'] },
  ],
  craftOfMonth: 9,

  devices: [
    { name: 'Framework Laptop 13', category: 'laptop', photo: 51 },
    { name: 'PINE64 Pinecil V1', category: 'lutownica', photo: 52 },
    { name: 'PINE64 Pinebook Pro', category: 'laptop', photo: 53 },
    { name: 'PINE64 PinePhone', category: 'telefon', photo: 54 },
    { name: 'PINE64 PinePhone Pro', category: 'telefon', photo: 55 },
    { name: 'Flipper Zero', category: 'narzędzie', photo: 56 },
    { name: 'Raspberry Pi 4 Model B', category: 'komputer jednopłytkowy', photo: 57 },
    { name: 'Arduino UNO R3', category: 'płytka rozwojowa', photo: 58 },
    { name: 'PINE64 PineTime', category: 'smartwatch', photo: 59 },
    { name: 'Fairphone 4', category: 'telefon', photo: 60 },
    { name: 'Fairphone 5', category: 'telefon', photo: 61 },
    { name: 'Purism Librem 5', category: 'telefon', photo: 62 },
    { name: 'CZ.NIC Turris Omnia', category: 'router', photo: 63 },
    { name: 'TP-Link TL-WR841N v9', category: 'router', photo: 64 },
    { name: 'GL.iNet GL-AR150', category: 'router', photo: 65 },
    { name: 'Linksys WRT54GL v1.1', category: 'router', photo: 66 },
    { name: 'PINE64 PineNote', category: 'czytnik e-book', photo: 67 },
    { name: 'System76 Launch Lite', category: 'klawiatura', photo: 68 },
    { name: 'Ibanez Tube Screamer TS808', category: 'efekt gitarowy', photo: 69 },
    { name: 'Korg monotron', category: 'syntezator', photo: 70 },
    { name: 'Korg monotron DELAY', category: 'syntezator', photo: 71 },
    { name: 'Korg monotron DUO', category: 'syntezator', photo: 72 },
  ],

  components: [
    { pn: 'ATmega32U4', name: 'Mikrokontroler AVR z USB', maker: 'Microchip', category: 'mikrokontroler' },
    { pn: 'ATmega328P', name: 'Mikrokontroler AVR', maker: 'Microchip', category: 'mikrokontroler' },
    { pn: 'RP2040', name: 'Mikrokontroler (2x Cortex-M0+)', maker: 'Raspberry Pi', category: 'mikrokontroler' },
    { pn: 'ESP32', name: 'SoC Wi-Fi + Bluetooth', maker: 'Espressif', category: 'moduł radiowy' },
    { pn: 'NE555', name: 'Timer 555', maker: 'Texas Instruments', category: 'układ scalony' },
    { pn: 'MAX7219', name: 'Sterownik wyświetlaczy LED', maker: 'Analog Devices', category: 'układ scalony' },
    { pn: 'DS3231', name: 'Zegar RTC z kompensacją temperatury', maker: 'Analog Devices', category: 'układ scalony' },
    { pn: 'LM317', name: 'Regulowany stabilizator napięcia', maker: 'Texas Instruments', category: 'zasilanie' },
    { pn: 'L7805', name: 'Stabilizator 5 V', maker: 'STMicroelectronics', category: 'zasilanie' },
    { pn: 'AMS1117-3.3', name: 'Stabilizator LDO 3,3 V', maker: 'Advanced Monolithic Systems', category: 'zasilanie' },
    { pn: 'TP4056', name: 'Ładowarka Li-Ion 1 A', maker: 'NanJing Top Power', category: 'zasilanie' },
    { pn: 'DW01A', name: 'Zabezpieczenie ogniwa Li-Ion', maker: 'Fortune Semiconductor', category: 'zasilanie' },
    { pn: 'TL072', name: 'Podwójny wzmacniacz operacyjny JFET', maker: 'Texas Instruments', category: 'wzmacniacz' },
    { pn: 'NE5532', name: 'Podwójny wzmacniacz operacyjny audio', maker: 'Texas Instruments', category: 'wzmacniacz' },
    { pn: 'LM386', name: 'Wzmacniacz mocy audio', maker: 'Texas Instruments', category: 'wzmacniacz' },
    { pn: 'TDA2030A', name: 'Wzmacniacz mocy audio 18 W', maker: 'STMicroelectronics', category: 'wzmacniacz' },
    { pn: 'NJM4558', name: 'Podwójny wzmacniacz operacyjny', maker: 'Nisshinbo (JRC)', category: 'wzmacniacz' },
    { pn: '1N4007', name: 'Dioda prostownicza', maker: '—', category: 'dioda' },
    { pn: '1N4148', name: 'Dioda sygnałowa', maker: '—', category: 'dioda' },
    { pn: 'BME280', name: 'Czujnik temperatury, wilgotności i ciśnienia', maker: 'Bosch', category: 'czujnik' },
    { pn: 'W25Q16JV', name: 'Pamięć Flash SPI 16 Mbit', maker: 'Winbond', category: 'pamięć' },
    { pn: 'PT2399', name: 'Układ echa audio', maker: 'Princeton Technology', category: 'audio' },
  ],

  threads: [
    { title: 'Jak bezpiecznie wylutować układy QFN?', user: 'salaan', replies: 2, when: 'dziś' },
    { title: 'Wzmacniacz z TDA2030A z głośników komputerowych', user: 'awrness', replies: 1, when: 'dziś' },
  ],

  leaderboard: [
    ['harry', 80], ['mrrooby', 67], ['salaan', 67], ['awrness', 67], ['arcy_morderca', 67], ['samara_morgaan', 37],
  ],
};
