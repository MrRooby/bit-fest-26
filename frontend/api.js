/**
 * Elektroświadomość — warstwa API (FastAPI + MariaDB + VLM OCR + LLM Asystent)
 * z pełnym, automatycznym fallbackiem na realne seedy z db/seed_users.sql i db/seed_content.sql.
 */
(function (global) {
  const DEFAULT_API_URL =
    localStorage.getItem('elektro_api_url') ||
    `http://${(typeof window !== 'undefined' && window.location && window.location.hostname) || '127.0.0.1'}:8000`;

  const FALLBACK_PHOTOS = {
    chip: 'https://images.pexels.com/photos/2582937/pexels-photo-2582937.jpeg?auto=compress&cs=tinysrgb&w=400&h=400&fit=crop',
    board: 'https://images.pexels.com/photos/1472443/pexels-photo-1472443.jpeg?auto=compress&cs=tinysrgb&w=400&h=400&fit=crop',
    laptop: 'https://images.pexels.com/photos/18105/pexels-photo.jpg?auto=compress&cs=tinysrgb&w=800&h=500&fit=crop',
    phone: 'https://images.pexels.com/photos/1092644/pexels-photo-1092644.jpeg?auto=compress&cs=tinysrgb&w=800&h=500&fit=crop',
  };

  // Realistyczne widełki estymacji cenowej (PLN), gdy tabela price_stats nie ma jeszcze transakcji
  const CATEGORY_PRICE_FALLBACK = {
    'Układy scalone': 8,
    'Mikrokontrolery': 18,
    'Zasilanie': 10,
    'Regulatory napięcia': 9,
    'Pamięć': 85,
    'Karty graficzne': 260,
    'Procesory': 185,
    'Dyski SSD': 125,
    'Tranzystory': 6,
    'Czujniki': 32,
    'Wzmacniacze': 14,
    'Złącza': 10,
    'Kondensatory': 5,
    'Rezystory': 4,
    'Chłodzenie': 25,
    'Kable': 15,
    'Sieć / Wi-Fi': 35,
  };

  // Dokładne dane startowe z db/seed_users.sql i db/seed_content.sql (fallback offline)
  const SEED_DB = {
    users: [
      { username: 'samara_morgaan', email: 'konrad.woloszyn@example.com', points: 420, level: 5 },
      { username: 'mrrooby',        email: 'bartosz.faruga@example.com',  points: 560, level: 6 },
      { username: 'salaan',         email: 'kinga.haratyk@example.com',   points: 390, level: 4 },
      { username: 'harry',          email: 'kamil.haratyk@example.com',   points: 480, level: 5 },
      { username: 'awrness',        email: 'roman.czarny@example.com',    points: 310, level: 4 },
      { username: 'arcy_morderca',  email: 'aleksander.polkowski@example.com', points: 290, level: 3 },
    ],
    components: [
      { id: 1,  part_number: 'NE555',          name: 'Timer NE555',                manufacturer: 'Texas Instruments',  category: 'Układy scalone',  description: 'Klasyczny układ czasowy do generatorów impulsów i migaczy LED.',         manufacturer_doc_url: 'https://www.ti.com/lit/ds/symlink/ne555.pdf', trust_points: 112, trust_rank: 'Zweryfikowane', median_price: 4,   img: FALLBACK_PHOTOS.chip,  devices: [1] },
      { id: 2,  part_number: 'LM317',          name: 'Regulator napięcia LM317',   manufacturer: 'STMicroelectronics', category: 'Zasilanie',       description: 'Regulowany stabilizator liniowy 1,25–37 V z odzysku zasilaczy.',          manufacturer_doc_url: 'https://www.ti.com/lit/ds/symlink/lm317.pdf', trust_points: 68,  trust_rank: 'Zaufane',       median_price: 7,   img: FALLBACK_PHOTOS.board, devices: [1] },
      { id: 3,  part_number: 'ESP32',          name: 'Moduł Wi-Fi/BT ESP32',       manufacturer: 'Espressif',          category: 'Mikrokontrolery', description: 'Dwurdzeniowy mikrokontroler Wi-Fi/BLE, świetny do projektów IoT.',       manufacturer_doc_url: 'https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf', trust_points: 105, trust_rank: 'Zweryfikowane', median_price: 15,  img: FALLBACK_PHOTOS.chip,  devices: [2] },
      { id: 4,  part_number: 'RP2040',         name: 'Mikrokontroler RP2040',      manufacturer: 'Raspberry Pi',       category: 'Mikrokontrolery', description: 'Dwurdzeniowy ARM Cortex-M0+ z PIO, często w makropadach i myszach.',     manufacturer_doc_url: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf', trust_points: 72, trust_rank: 'Zaufane', median_price: 5.5, img: FALLBACK_PHOTOS.chip, devices: [5] },
      { id: 5,  part_number: 'TP4056',         name: 'Ładowarka Li-Ion TP4056',    manufacturer: 'NanJing Top Power',  category: 'Zasilanie',       description: 'Układ ładowania ogniw 18650 (1 A) z modułów powerbanków.',               manufacturer_doc_url: null, trust_points: 54, trust_rank: 'Zaufane', median_price: 4, img: FALLBACK_PHOTOS.board, devices: [3] },
      { id: 6,  part_number: 'IRFZ44N',        name: 'MOSFET mocy IRFZ44N',        manufacturer: 'Infineon',           category: 'Tranzystory',     description: 'Tranzystor N-MOSFET 55 V / 49 A do przetwornic i sterowników silników.', manufacturer_doc_url: null, trust_points: 35, trust_rank: 'Potwierdzone', median_price: 6, img: FALLBACK_PHOTOS.board, devices: [] },
      { id: 7,  part_number: 'TDA2030A',       name: 'Wzmacniacz audio TDA2030A',  manufacturer: 'STMicroelectronics', category: 'Wzmacniacze',     description: 'Wzmacniacz mocy 18 W z aktywnych głośników komputerowych.',              manufacturer_doc_url: null, trust_points: 44, trust_rank: 'Potwierdzone', median_price: 10, img: FALLBACK_PHOTOS.board, devices: [] },
      { id: 8,  part_number: 'PT2399',         name: 'Procesor echa PT2399',       manufacturer: 'Princeton Tech',     category: 'Wzmacniacze',     description: 'Cyfrowy układ opóźniający do efektów gitarowych delay/echo.',            manufacturer_doc_url: null, trust_points: 28, trust_rank: 'Potwierdzone', median_price: 9, img: FALLBACK_PHOTOS.chip, devices: [4] },
      { id: 9,  part_number: 'PMW3360DM-T2QU', name: 'Czujnik optyczny PMW3360',   manufacturer: 'PixArt',             category: 'Czujniki',        description: 'Precyzyjny sensor optyczny z myszy gamingowych (do 12 000 CPI).',        manufacturer_doc_url: null, trust_points: 61, trust_rank: 'Zaufane', median_price: 38, img: FALLBACK_PHOTOS.chip, devices: [5] },
      { id: 10, part_number: 'STM32F103C8T6',  name: 'Mikrokontroler STM32F103',   manufacturer: 'STMicroelectronics', category: 'Mikrokontrolery', description: 'Popularny ARM Cortex-M3 72 MHz (Blue Pill) z demontażu sterowników.',    manufacturer_doc_url: null, trust_points: 88, trust_rank: 'Zaufane', median_price: 16, img: FALLBACK_PHOTOS.chip, devices: [] },
      { id: 11, part_number: 'ATmega328P',     name: 'Mikrokontroler ATmega328P',  manufacturer: 'Microchip',          category: 'Mikrokontrolery', description: '8-bitowy AVR znany z Arduino Uno/Nano, łatwy do przeprogramowania.',     manufacturer_doc_url: null, trust_points: 120, trust_rank: 'Zweryfikowane', median_price: 12, img: FALLBACK_PHOTOS.chip, devices: [] },
    ],
    devices: [
      { id: 1, manufacturer: 'TP-Link',     model: 'TL-WR841N v9',       category: 'Sieć',        trade: 'Router TP-Link WR841N', ean: '6935364050597', description: 'Popularny router Wi-Fi — bogate źródło stabilizatorów, dławików i flasha SPI.', trust_points: 75,  trust_rank: 'Zaufane',       median_price: 25,  img: FALLBACK_PHOTOS.board,  parts: [[2, 1], [1, 1]] },
      { id: 2, manufacturer: 'Pine64',      model: 'Pinecil V2',         category: 'Narzędzia',   trade: 'Lutownica Pinecil V2',  ean: '0000000000001', description: 'Otwarta lutownica USB-C RISC-V z modułową grzałką.',                         trust_points: 115, trust_rank: 'Zweryfikowane', median_price: 140, img: FALLBACK_PHOTOS.board,  parts: [[3, 1]] },
      { id: 3, manufacturer: 'Fairphone',   model: 'Fairphone 4',        category: 'Telefony',    trade: 'Fairphone 4 5G',        ean: '8718819372134', description: 'Modułowy smartfon naprawialny śrubokrętem krzyżakowym.',                     trust_points: 90,  trust_rank: 'Zaufane',       median_price: 450, img: FALLBACK_PHOTOS.phone,  parts: [[5, 1]] },
      { id: 4, manufacturer: 'Korg',        model: 'monotron',           category: 'Audio',       trade: 'Korg monotron analog',  ean: '4959112075566', description: 'Kieszonkowy syntezator analogowy ze schematem dostępnym oficjalnie.',        trust_points: 62,  trust_rank: 'Zaufane',       median_price: 175, img: FALLBACK_PHOTOS.board,  parts: [[8, 1]] },
      { id: 5, manufacturer: 'Custom',      model: 'Mouse (RP2040)',     category: 'Peryferia',   trade: 'Mysz na RP2040',        ean: '0000000000002', description: 'Mysz z sensorem PixArt PMW3360 i kontrolerem RP2040.',                       trust_points: 40,  trust_rank: 'Potwierdzone',  median_price: 85,  img: FALLBACK_PHOTOS.laptop, parts: [[4, 1], [9, 1]] },
    ],
    listings: [
      { id: 1, type: 'give',  title: 'Oddam routery TP-Link',           description: 'Dwa sprawne TL-WR841N, do odbioru osobistego.', component_id: null, device_id: 1,    price: 0,   latitude: 50.06465, longitude: 19.94498, place: 'Kraków',    is_active: true, trust_points: 40, trust_rank: 'Potwierdzone', seller: { username: 'mrrooby', level: 6 }, img: FALLBACK_PHOTOS.board,  faults: [] },
      { id: 2, type: 'sell',  title: 'Fairphone 4 – uszkodzony',        description: 'Działa, ale zbity wyświetlacz. Reszta modułów sprawna.', component_id: null, device_id: 3, price: 450, latitude: 54.35203, longitude: 18.64664, place: 'Gdańsk',    is_active: true, trust_points: 52, trust_rank: 'Zaufane',      seller: { username: 'samara_morgaan', level: 5 }, img: FALLBACK_PHOTOS.phone, faults: [{ description: 'Zbity wyświetlacz' }] },
      { id: 3, type: 'give',  title: 'Oddam moduły TP4056',             description: 'Kilkanaście sztuk z rozebranych powerbanków, sprawne.', component_id: 5, device_id: null, price: 0, latitude: 54.34700, longitude: 18.65000, place: 'Gdańsk',    is_active: true, trust_points: 60, trust_rank: 'Zaufane',      seller: { username: 'samara_morgaan', level: 5 }, img: FALLBACK_PHOTOS.board, faults: [] },
      { id: 4, type: 'seek',  title: 'Szukam PT2399',                   description: 'Potrzebne do budowy gitarowego delaya.', component_id: 8, device_id: null, price: null, latitude: 52.22968, longitude: 21.01223, place: 'Warszawa',  is_active: true, trust_points: 18, trust_rank: 'Potwierdzone', seller: { username: 'salaan', level: 4 }, img: FALLBACK_PHOTOS.chip, faults: [] },
      { id: 5, type: 'trade', title: 'Wymienię RP2040 na ATmega32U4',   description: 'Mam kilka RP2040 z demontażu, szukam ATmega32U4.', component_id: 4, device_id: null, price: null, latitude: 51.10788, longitude: 17.03854, place: 'Wrocław',   is_active: true, trust_points: 45, trust_rank: 'Potwierdzone', seller: { username: 'harry', level: 5 }, img: FALLBACK_PHOTOS.chip, faults: [] },
      { id: 6, type: 'sell',  title: 'ESP32 z demontażu (sprawdzone)',  description: 'Wylutowane, przetestowane Wi-Fi i GPIO.', component_id: 3, device_id: null, price: 15, latitude: 50.06143, longitude: 19.93658, place: 'Kraków',    is_active: true, trust_points: 85, trust_rank: 'Zaufane',      seller: { username: 'mrrooby', level: 6 }, img: FALLBACK_PHOTOS.chip, faults: [] },
      { id: 7, type: 'sell',  title: 'Czujnik optyczny PMW3360',        description: 'Z rozebranej myszy gamingowej, komplet z soczewką.', component_id: 9, device_id: null, price: 40, latitude: 53.42854, longitude: 14.55281, place: 'Szczecin',  is_active: true, trust_points: 65, trust_rank: 'Zaufane',      seller: { username: 'arcy_morderca', level: 3 }, img: FALLBACK_PHOTOS.chip, faults: [] },
      { id: 8, type: 'trade', title: 'Wymienię STM32F103 na ESP32',     description: 'Sprawne płytki STM32F103C8T6 z demontażu.', component_id: 10, device_id: null, price: null, latitude: 53.43000, longitude: 14.55000, place: 'Szczecin', is_active: true, trust_points: 32, trust_rank: 'Potwierdzone', seller: { username: 'arcy_morderca', level: 3 }, img: FALLBACK_PHOTOS.chip, faults: [] },
    ],
    inventory: [
      { id: 101, component: null, device: { id: 3, manufacturer: 'Fairphone', model: 'Fairphone 4' }, quantity: 1, is_public: true, faults: [{ id: 1, description: 'Zbity wyświetlacz' }] },
      { id: 102, component: { id: 5, part_number: 'TP4056', name: 'Ładowarka Li-Ion TP4056' }, device: null, quantity: 12, is_public: true, faults: [] },
      { id: 103, component: { id: 6, part_number: 'IRFZ44N', name: 'MOSFET mocy IRFZ44N' }, device: null, quantity: 6, is_public: true, faults: [] },
      { id: 104, component: { id: 1, part_number: 'NE555', name: 'Timer NE555' }, device: null, quantity: 4, is_public: true, faults: [] },
    ],
    instructions: [
      { id: 1, title: 'Migacz LED na NE555', author: { id: 1, username: 'mrrooby' }, components: [{ component_id: 1, part_number: 'NE555', name: 'Timer NE555', quantity: 1 }], content: '## Co potrzebujesz\n- NE555\n- rezystory 1 kΩ, 10 kΩ, 330 Ω\n- kondensator 100 µF i 10 nF\n\n## Kroki\n1. Połącz NE555 w trybie astabilnym (R1=1 kΩ, R2=10 kΩ).\n2. Zewrzyj piny 2 i 6, podłącz kondensator 100 µF do masy.\n3. Wyjście (pin 3) przez 330 Ω do diody LED.', img: FALLBACK_PHOTOS.chip, downloaded: true },
      { id: 2, title: 'Regulowany zasilacz laboratoryjny na LM317', author: { id: 3, username: 'harry' }, components: [{ component_id: 2, part_number: 'LM317', name: 'Regulator napięcia LM317', quantity: 1 }], content: '## Co potrzebujesz\n- LM317 z radiatorem\n- rezystor 240 Ω, potencjometr 5 kΩ\n- dioda 1N4007 i zasilacz z laptopa\n\n## Kroki\n1. Rezystor 240 Ω między wyjściem a nóżką ADJ.\n2. Potencjometr 5 kΩ między ADJ a masą.\n3. Vout = 1,25 V · (1 + R2 / R1), zakres 1,25–27 V.', img: FALLBACK_PHOTOS.board, downloaded: true },
      { id: 3, title: 'Ładowarka ogniwa 18650 z modułów powerbanka', author: { id: 4, username: 'samara_morgaan' }, components: [{ component_id: 5, part_number: 'TP4056', name: 'Ładowarka Li-Ion TP4056', quantity: 1 }], content: '## Co potrzebujesz\n- TP4056 z zabezpieczeniem DW01A\n- ogniwo 18650 odzyskane z baterii laptopa\n\n## Kroki\n1. Zmierz napięcie ogniwa — poniżej 2,5 V nie ładuj.\n2. Podłącz ogniwo do B+/B- modułu.\n3. Ładuj na niepalnym podłożu pod nadzorem.', img: FALLBACK_PHOTOS.board, downloaded: true },
      { id: 4, title: 'Wzmacniacz audio z TDA2030A z głośników PC', author: { id: 5, username: 'awrness' }, components: [{ component_id: 7, part_number: 'TDA2030A', name: 'Wzmacniacz audio TDA2030A', quantity: 1 }], content: '## Co potrzebujesz\n- TDA2030A z radiatorem\n- 2 diody 1N4007, zasilacz 12–24 V\n\n## Kroki\n1. Wylutuj TDA2030A razem z radiatorem.\n2. Zbuduj układ aplikacyjny z noty katalogowej ST.\n3. Nie uruchamiaj bez radiatora!', img: FALLBACK_PHOTOS.board, downloaded: false },
    ],
    threads: [
      { id: 1, title: 'Jak sprawdzić sprawny LM317 z wylutu?', author: 'mrrooby', reply_count: 2, posts: [{ author: 'mrrooby', author_level: 6, content: 'Czy pomiar napięcia bez obciążenia wystarczy, żeby wykluczyć uszkodzony LM317?' }, { author: 'harry', author_level: 5, content: 'Lepiej podpiąć choćby rezystor 100 Ω jako obciążenie — uszkodzone sztuki siadają pod prądem.' }, { author: 'samara_morgaan', author_level: 5, content: 'Potwierdzam, przy okazji sprawdź temperaturę radiatora.' }] },
      { id: 2, title: 'Odzysk ogniw 18650 ze starych baterii laptopowych', author: 'samara_morgaan', reply_count: 1, posts: [{ author: 'samara_morgaan', author_level: 5, content: 'Jakie progi rezystancji wewnętrznej uznajecie za bezpieczne do powerbanka?' }, { author: 'awrness', author_level: 4, content: 'Poniżej 80 mΩ do niskich prądów, powyżej 120 mΩ oddaję do PSZOK.' }] },
    ],
  };

  const TYPE_PL = { give: 'oddam', seek: 'szukam', sell: 'sprzedam', trade: 'wymienię' };
  const TYPE_EN = { oddam: 'give', szukam: 'seek', sprzedam: 'sell', wymienię: 'trade', give: 'give', seek: 'seek', sell: 'sell', trade: 'trade' };

  function estimateCategoryPrice(category, name = '') {
    const text = `${category || ''} ${name || ''}`.toLowerCase();
    if (/gpu|rtx|gtx|radeon|graficzn/.test(text)) return 260;
    if (/cpu|procesor|intel|ryzen|core i/.test(text)) return 185;
    if (/ssd|nvme|m\.2/.test(text)) return 125;
    if (/ram|ddr4|ddr5|sodimm|pamięć/.test(text)) return 95;
    if (/esp32|stm32/.test(text)) return 18;
    if (/rp2040|atmega/.test(text)) return 10;
    if (/wentylator|fan|chłodz/.test(text)) return 25;
    if (/wi-?fi|sieciow|pcie/.test(text)) return 35;
    if (/sata|kabel|przewód/.test(text)) return 15;
    if (/zasilacz|psu/.test(text)) return 55;
    if (/płyta główna|motherboard/.test(text)) return 140;
    if (/czujnik|sensor|pmw/.test(text)) return 35;
    return CATEGORY_PRICE_FALLBACK[category] || 18;
  }

  /** Wycina realny fragment [0..1] bbox z przesłanego zdjęcia za pomocą <canvas> */
  async function cropBboxFromImage(imgEl, bbox) {
    try {
      const w = imgEl.naturalWidth || imgEl.width;
      const h = imgEl.naturalHeight || imgEl.height;
      if (!w || !h) return imgEl.src;
      const pad = 0.03;
      const bx = Math.max(0, (bbox.x || 0) - pad);
      const by = Math.max(0, (bbox.y || 0) - pad);
      const bw = Math.min(1 - bx, (bbox.w || 0.35) + pad * 2);
      const bh = Math.min(1 - by, (bbox.h || 0.35) + pad * 2);
      const sx = Math.floor(bx * w), sy = Math.floor(by * h);
      const sw = Math.max(24, Math.floor(bw * w)), sh = Math.max(24, Math.floor(bh * h));
      const c = document.createElement('canvas');
      c.width = Math.min(480, sw);
      c.height = Math.min(360, sh);
      const ctx = c.getContext('2d');
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.88);
    } catch (_) {
      return imgEl.src;
    }
  }

  const ElektroAPI = {
    baseUrl: DEFAULT_API_URL.replace(/\/+$/, ''),
    live: false,
    serverInfo: { name: 'Stacja Północ (Seed DB)', version: '0.1.0' },
    vlmStatus: { enabled: false, max_image_mb: 10 },
    assistantStatus: { enabled: false, max_question_chars: 2000 },
    seed: SEED_DB,
    photos: FALLBACK_PHOTOS,
    TYPE_PL,
    TYPE_EN,
    estimateCategoryPrice,
    cropBboxFromImage,

    setBaseUrl(url) {
      this.baseUrl = String(url || '').trim().replace(/\/+$/, '');
      localStorage.setItem('elektro_api_url', this.baseUrl);
    },

    async req(path, opts = {}, username = '') {
      const headers = { ...(opts.headers || {}) };
      if (username) headers['X-User'] = username;
      if (opts.json !== undefined) {
        headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(opts.json);
        delete opts.json;
      }
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), opts.timeoutMs || 6500);
      try {
        const res = await fetch(`${this.baseUrl}${path}`, { ...opts, headers, signal: ctrl.signal });
        clearTimeout(timeout);
        const text = await res.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) { data = { detail: text }; }
        if (!res.ok) {
          const msg = data?.message || data?.detail || `HTTP ${res.status}`;
          const err = new Error(msg);
          err.status = res.status;
          err.code = data?.error || null;
          err.data = data;
          // Retry-After w sekundach (cross-origin widoczny tylko, gdy backend go wystawia w CORS expose_headers)
          const ra = parseInt(res.headers.get('Retry-After') || '', 10);
          err.retryAfter = Number.isFinite(ra) && ra >= 0 ? ra : null;
          throw err;
        }
        return data;
      } catch (e) {
        clearTimeout(timeout);
        throw e;
      }
    },

    async checkConnection() {
      try {
        const info = await this.req('/api/server', { timeoutMs: 2500 });
        this.live = true;
        this.serverInfo = info;
        try { this.vlmStatus = await this.req('/api/identification/status', { timeoutMs: 2500 }); } catch (_) { this.vlmStatus = { enabled: false, max_image_mb: 10 }; }
        try { this.assistantStatus = await this.req('/api/assistant/status', { timeoutMs: 2500 }); } catch (_) { this.assistantStatus = { enabled: false, max_question_chars: 2000 }; }
        return true;
      } catch (_) {
        this.live = false;
        this.vlmStatus = { enabled: false, max_image_mb: 10 };
        this.assistantStatus = { enabled: false, max_question_chars: 2000 };
        return false;
      }
    },

    async loadAll(username) {
      if (!this.live) {
        return {
          users: [...SEED_DB.users],
          components: [...SEED_DB.components],
          devices: [...SEED_DB.devices],
          listings: [...SEED_DB.listings],
          inventory: [...SEED_DB.inventory],
          instructions: [...SEED_DB.instructions],
          threads: [...SEED_DB.threads],
        };
      }
      const [uRes, cRes, dRes, lRes, iRes, tRes] = await Promise.all([
        this.req('/api/users?limit=50').catch(() => ({ items: SEED_DB.users })),
        this.req('/api/components?limit=100').catch(() => ({ items: SEED_DB.components })),
        this.req('/api/devices?limit=100').catch(() => ({ items: SEED_DB.devices })),
        this.req('/api/listings?limit=100').catch(() => ({ items: SEED_DB.listings })),
        this.req('/api/instructions?limit=50').catch(() => ({ items: SEED_DB.instructions })),
        this.req('/api/forum/threads?limit=50').catch(() => ({ items: SEED_DB.threads })),
      ]);
      let invRes = { items: [] };
      if (username) {
        invRes = await this.req('/api/inventory?limit=100', {}, username).catch(() => ({ items: [] }));
      }
      return {
        users: uRes.items || uRes || [],
        components: cRes.items || cRes || [],
        componentsTotal: cRes.total ?? (cRes.items || []).length,
        devices: dRes.items || dRes || [],
        devicesTotal: dRes.total ?? (dRes.items || []).length,
        listings: lRes.items || lRes || [],
        inventory: invRes.items || invRes || [],
        instructions: iRes.items || iRes || [],
        threads: tRes.items || tRes || [],
      };
    },

    async searchCatalog(type, q) {
      if (!this.live) return null;
      const ep = type === 'device' ? '/api/devices' : '/api/components';
      const qs = q ? `?q=${encodeURIComponent(q)}&limit=60` : '?limit=60';
      return await this.req(`${ep}${qs}`, { timeoutMs: 5000 });
    },

    async getDetail(kind, id) {
      if (!this.live || !id) return null;
      const map = {
        component: `/api/components/${id}`,
        device: `/api/devices/${id}`,
        listing: `/api/listings/${id}`,
        guide: `/api/instructions/${id}`,
        thread: `/api/forum/threads/${id}`,
      };
      if (!map[kind]) return null;
      return await this.req(map[kind], { timeoutMs: 5000 }).catch(() => null);
    },

    async getPrice(itemType, itemId) {
      if (this.live && itemId) {
        try {
          return await this.req(`/api/prices/${itemType}/${itemId}`, { timeoutMs: 3000 });
        } catch (_) {}
      }
      const pool = itemType === 'device' ? SEED_DB.devices : SEED_DB.components;
      const found = pool.find(x => String(x.id) === String(itemId));
      const med = found?.median_price ?? null;
      return {
        item_type: itemType,
        item_id: itemId,
        medians: {
          week:  med != null ? { median_price: med, sales_count: 3 } : null,
          month: med != null ? { median_price: med, sales_count: 9 } : null,
          all:   med != null ? { median_price: med, sales_count: 14 } : null,
        },
        supply: { inventory_users: 2, listings: 2 },
        demand: { listings: 1 },
      };
    },

    /** Prawdziwa identyfikacja VLM + OCR: POST /api/identification/identify */
    async identifyPhoto(file, scanType = 'pcb') {
      if (!this.live || !this.vlmStatus.enabled) return null;
      const fd = new FormData();
      fd.append('file', file);
      fd.append('scan_type', scanType);
      return await this.req('/api/identification/identify', {
        method: 'POST',
        body: fd,
        timeoutMs: 65000,
      });
    },

    /**
     * Prawdziwy asystent LLM: POST /api/assistant/ask.
     * Nie zwraca null: gdy asystent jest niedostępny albo serwer zwróci błąd, rzuca Error
     * z polami code / status / retryAfter (obsługę robi czat w app.js).
     * Opcjonalny kontekst: { componentId, deviceId } → component_id / device_id.
     */
    async askAssistant(question, history, username, includeInventory = true, { componentId = null, deviceId = null } = {}) {
      if (!this.live) {
        const err = new Error('Brak połączenia z serwerem.');
        err.code = 'offline';
        throw err;
      }
      if (!this.assistantStatus.enabled) {
        const err = new Error('Asystent AI jest wyłączony na tym serwerze.');
        err.code = 'assistant_disabled';
        throw err;
      }
      const json = {
        question,
        include_inventory: Boolean(username && includeInventory),
        history: history.slice(-8),
      };
      if (componentId != null && componentId !== '') json.component_id = Number(componentId);
      if (deviceId != null && deviceId !== '') json.device_id = Number(deviceId);
      return await this.req('/api/assistant/ask', {
        method: 'POST',
        json,
        // Kontrakt: serwer czeka do 15 s na slot i do 45 s na model, więc klient min. 75 s
        timeoutMs: 75000,
      }, username);
    },

    async createListing(payload, username) {
      return await this.req('/api/listings', { method: 'POST', json: payload }, username);
    },

    async uploadImage(file, itemType, itemId, username) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('item_type', itemType);
      fd.append('item_id', String(itemId));
      return await this.req('/api/images', { method: 'POST', body: fd, timeoutMs: 25000 }, username);
    },

    async addInventory(payload, username) {
      return await this.req('/api/inventory', { method: 'POST', json: payload }, username);
    },

    async vote(itemType, itemId, username) {
      return await this.req('/api/votes', { method: 'POST', json: { item_type: itemType, item_id: Number(itemId) } }, username);
    },
  };

  global.ElektroAPI = ElektroAPI;
})(window);
