/**
 * Elektroświadomość — główny kontroler aplikacji (Telefon 1:1 + Komputer NASA Cockpit)
 * Połączony z prawdziwym API FastAPI/MariaDB/VLM/LLM + zintegrowany Czat Kaczki i Skaner z Workiem.
 */
(function () {
  const API = window.ElektroAPI;
  const $ = id => document.getElementById(id);
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Preload 2D EEVEE duck sprites
  ['walk_0', 'walk_1', 'walk_2', 'walk_3', 'push', 'idle_closed', 'talk_open', 'point_tl', 'point_tr', 'point_bl', 'point_br', 'gather']
    .forEach(n => { const i = new Image(); i.src = `assets/duck/${n}.png`; });

  // ── Stan aplikacji (zasilany z prawdziwego API albo seedów MariaDB) ──
  let appMode = localStorage.getItem('nostromo_view_mode') || 'desktop';
  let users = [...API.seed.users];
  let components = [...API.seed.components];
  let componentsTotal = API.seed.components.length;
  let devices = [...API.seed.devices];
  let devicesTotal = API.seed.devices.length;
  let listings = [...API.seed.listings];
  let inventory = [...API.seed.inventory];
  let instructions = [...API.seed.instructions];
  let threads = [...API.seed.threads];
  let activeDetail = null;
  let searchDebounce = null;

  let online = true;
  let user = localStorage.getItem('elektro_user') || 'samara_morgaan';
  let view = 'home';
  let tab = 'catalog';
  const windowState = { id: null };
  let navHistory = [];
  let navIndex = -1;
  let currentBreadcrumbs = [];
  let navDetailSeq = 0;

  let catalogType = 'component';
  let category = 'Wszystkie';
  let verifiedOnly = false;
  let search = '';
  let stockMode = 'items';
  let communityMode = 'forum';
  let chatsMode = 'chat';
  let marketType = 'wszystkie';
  let marketItem = 'wszystkie';
  let marketMode = 'list';
  let compact = false;
  let theme = localStorage.getItem('elektro_theme') || 'dark';
  let language = 'pl';
  let paletteOpen = false;
  let languageOpen = false;
  let formKind = '';
  let formSource = '';
  let editTarget = null;
  let map = null;

  // Historia rozmowy z AI Kaczką (kompatybilna z /api/assistant/ask)
  let duckChatHistory = [];
  let duckChatTurns = [
    { role: 'assistant', text: 'Witaj, naczelny złomiarzu. Czego dzisiaj szukasz?', listings: [], sources: [] }
  ];
  let duckChatBusy = false;
  let duckChatterTimer = null;

  // Ostatni wynik skanu VLM (do przycisku Utwórz ogłoszenie)
  let lastScanSummary = null;
  let lastScanFile = null;

  // ── Pomocniki ──
  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.style.display = 'block';
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.style.display = 'none'; }, 3600);
  }

  function findComponent(id) { return components.find(c => String(c.id) === String(id)); }
  function findDevice(id) { return devices.find(d => String(d.id) === String(id)); }
  function itemLabel(l) {
    if (l.component_id) return findComponent(l.component_id)?.name || `Komponent #${l.component_id}`;
    if (l.device_id) {
      const d = findDevice(l.device_id);
      return d ? `${d.manufacturer} ${d.model}` : `Urządzenie #${l.device_id}`;
    }
    return '';
  }
  function formatPrice(val, type) {
    if (type === 'give') return '0 zł (Oddam)';
    if (type === 'trade') return 'Wymiana';
    if (type === 'seek') return 'Szukam';
    if (val === null || val === undefined || val === '') return '—';
    return `${Number(val).toFixed(0)} zł`;
  }
  function trustBadge(rank, pts) {
    const r = rank || 'Nowe';
    const cls = (r === 'Zweryfikowane' || r === 'Zaufane') ? 'good' : (r === 'Nowe' ? 'warn' : '');
    const glyph = cls === 'good' ? '■' : (cls === 'warn' ? '○' : '▲');
    return `<span class="tag ${cls}">${glyph} ${safe(r)}${pts != null ? ` (${pts})` : ''}</span>`;
  }
  function listingImg(l) {
    if (l.images?.length && API.live) return `${API.baseUrl}/api/images/${l.images[0].id}`;
    if (l.img) return l.img;
    return l.device_id ? API.photos.laptop : API.photos.board;
  }

  // ── Przełącznik Telefon / Komputer ──
  function setAppMode(mode) {
    appMode = mode === 'desktop' ? 'desktop' : 'mobile';
    localStorage.setItem('nostromo_view_mode', appMode);
    document.body.classList.toggle('mode-mobile', appMode === 'mobile');
    document.body.classList.toggle('mode-desktop', appMode === 'desktop');
    const mBtn = $('mode-mobile-btn'), dBtn = $('mode-desktop-btn');
    mBtn.classList.toggle('active', appMode === 'mobile');
    dBtn.classList.toggle('active', appMode === 'desktop');
    mBtn.setAttribute('aria-pressed', String(appMode === 'mobile'));
    dBtn.setAttribute('aria-pressed', String(appMode === 'desktop'));
    if (map && typeof map.invalidateSize === 'function') setTimeout(() => map.invalidateSize(), 60);
  }
  $('mode-mobile-btn').addEventListener('click', () => setAppMode('mobile'));
  $('mode-desktop-btn').addEventListener('click', () => setAppMode('desktop'));

  // =========================================================================
  // ARCHITEKTURA NAWIGACJI SPA (History API + Hash Routing + Scroll + Breadcrumbs)
  // =========================================================================
  if ('scrollRestoration' in history) {
    try { history.scrollRestoration = 'manual'; } catch (_) {}
  }

  function snapshotSubState() {
    return {
      catalogType,
      category,
      verifiedOnly,
      search,
      stockMode,
      communityMode,
      marketMode,
      marketType,
      marketItem,
    };
  }

  function applySubState(sub) {
    if (!sub) return;
    if (sub.catalogType !== undefined) catalogType = sub.catalogType;
    if (sub.category !== undefined) category = sub.category;
    if (sub.verifiedOnly !== undefined) verifiedOnly = sub.verifiedOnly;
    if (sub.search !== undefined) search = sub.search;
    if (sub.stockMode !== undefined) stockMode = sub.stockMode;
    if (sub.communityMode !== undefined) communityMode = sub.communityMode;
    if (sub.marketMode !== undefined) marketMode = sub.marketMode;
    if (sub.marketType !== undefined) marketType = sub.marketType;
    if (sub.marketItem !== undefined) marketItem = sub.marketItem;
  }

  function getOwnerNav(v, fk = formKind) {
    if (v === 'home' || v === 'conversation') return 'home';
    if (['catalog', 'component', 'device', 'guide'].includes(v)) return 'catalog';
    if (v === 'stock') return 'stock';
    if (['market', 'listing'].includes(v)) return 'market';
    if (['community', 'chats', 'thread', 'person'].includes(v)) return 'community';
    if (v === 'profile') return 'profile';
    if (['settings', 'start', 'notifications'].includes(v)) return 'settings';
    if (v === 'form') {
      if (fk === 'component') return 'catalog';
      if (fk === 'thread') return 'community';
      return 'market';
    }
    return 'home';
  }

  function getParentRoute(v, fk = formKind) {
    if (v === 'home') return null;
    if (v === 'component') return { view: 'catalog', sub: { catalogType: 'component' } };
    if (v === 'device') return { view: 'catalog', sub: { catalogType: 'device' } };
    if (v === 'guide') return { view: 'catalog', sub: { catalogType: 'guide' } };
    if (v === 'listing') return { view: 'market' };
    if (v === 'thread') return { view: 'community', sub: { communityMode: 'forum' } };
    if (v === 'person') return { view: 'community', sub: { communityMode: 'chat' } };
    if (v === 'chats') return { view: 'community', sub: { communityMode: 'forum' } };
    if (v === 'form') {
      if (fk === 'component') return { view: 'catalog', sub: { catalogType: 'component' } };
      if (fk === 'thread') return { view: 'community', sub: { communityMode: 'forum' } };
      return { view: 'market' };
    }
    return { view: 'home' };
  }

  function routeToHash(entry) {
    const v = entry.view;
    const id = entry.id != null ? encodeURIComponent(String(entry.id)) : '';
    const sub = entry.sub || {};
    if (v === 'home') return '#/';
    if (v === 'catalog') {
      if (sub.catalogType === 'device') return '#/catalog/devices';
      if (sub.catalogType === 'guide') return '#/catalog/guides';
      return '#/catalog';
    }
    if (v === 'component') return `#/catalog/component/${id}`;
    if (v === 'device') return `#/catalog/device/${id}`;
    if (v === 'guide') return `#/catalog/guide/${id}`;
    if (v === 'stock') return sub.stockMode === 'make' ? '#/stock/make' : '#/stock';
    if (v === 'market') return sub.marketMode === 'map' ? '#/market/map' : '#/market';
    if (v === 'listing') return `#/market/listing/${id}`;
    if (v === 'community') return sub.communityMode === 'chat' ? '#/community/chat' : '#/community';
    if (v === 'chats') return '#/community/chat';
    if (v === 'thread') return `#/community/thread/${id}`;
    if (v === 'person') return `#/community/user/${id}`;
    if (v === 'conversation') return '#/assistant';
    if (v === 'profile') return '#/profile';
    if (v === 'settings' || v === 'start') return '#/settings';
    if (v === 'notifications') return '#/notifications';
    if (v === 'form') return `#/new/${encodeURIComponent(entry.formKind || 'listing')}`;
    return '#/';
  }

  function parseHashRoute(hashStr) {
    const raw = String(hashStr || '').replace(/^#\/?/, '').trim();
    if (!raw || raw === 'scanner') return { view: 'home', id: null, formKind: '', sub: {} };
    const parts = raw.split('/').map(p => { try { return decodeURIComponent(p); } catch (_) { return p; } });
    const [a, b, c] = parts;
    if (a === 'catalog') {
      if (b === 'component' && c) return { view: 'component', id: c, formKind: '', sub: { catalogType: 'component' } };
      if (b === 'device' && c) return { view: 'device', id: c, formKind: '', sub: { catalogType: 'device' } };
      if (b === 'guide' && c) return { view: 'guide', id: c, formKind: '', sub: { catalogType: 'guide' } };
      if (b === 'devices') return { view: 'catalog', id: null, formKind: '', sub: { catalogType: 'device' } };
      if (b === 'guides') return { view: 'catalog', id: null, formKind: '', sub: { catalogType: 'guide' } };
      return { view: 'catalog', id: null, formKind: '', sub: { catalogType: 'component' } };
    }
    if (a === 'stock') return { view: 'stock', id: null, formKind: '', sub: { stockMode: b === 'make' ? 'make' : 'items' } };
    if (a === 'market') {
      if (b === 'listing' && c) return { view: 'listing', id: c, formKind: '', sub: {} };
      return { view: 'market', id: null, formKind: '', sub: { marketMode: b === 'map' ? 'map' : 'list' } };
    }
    if (a === 'community') {
      if (b === 'thread' && c) return { view: 'thread', id: c, formKind: '', sub: { communityMode: 'forum' } };
      if (b === 'user' && c) return { view: 'person', id: c, formKind: '', sub: { communityMode: 'chat' } };
      if (b === 'chat') return { view: 'community', id: null, formKind: '', sub: { communityMode: 'chat' } };
      return { view: 'community', id: null, formKind: '', sub: { communityMode: 'forum' } };
    }
    if (a === 'assistant') return { view: 'conversation', id: 'AI Kaczka', formKind: '', sub: {} };
    if (a === 'profile') return { view: 'profile', id: null, formKind: '', sub: {} };
    if (a === 'settings') return { view: 'settings', id: null, formKind: '', sub: {} };
    if (a === 'notifications') return { view: 'notifications', id: null, formKind: '', sub: {} };
    if (a === 'new') return { view: 'form', id: null, formKind: b || 'listing', sub: {} };
    return { view: 'home', id: null, formKind: '', sub: {} };
  }

  function routeKey(entry) {
    const sub = entry.sub || {};
    const subKey = entry.view === 'catalog' ? sub.catalogType
      : entry.view === 'stock' ? sub.stockMode
      : entry.view === 'community' ? sub.communityMode
      : entry.view === 'market' ? sub.marketMode
      : '';
    return `${entry.view}|${entry.id ?? ''}|${entry.formKind || ''}|${subKey || ''}`;
  }

  function getEntityTitle(v, id) {
    const det = (activeDetail && String(activeDetail.id) === String(id)) ? activeDetail : null;
    if (v === 'component') {
      const c = det || findComponent(id);
      return c ? (c.name || c.part_number) : `KOMPONENT #${id}`;
    }
    if (v === 'device') {
      const d = det || findDevice(id);
      return d ? `${d.manufacturer} ${d.model}`.trim() : `URZĄDZENIE #${id}`;
    }
    if (v === 'guide') {
      const g = det || instructions.find(x => String(x.id) === String(id));
      return g ? g.title : `INSTRUKCJA #${id}`;
    }
    if (v === 'listing') {
      const l = det || listings.find(x => String(x.id) === String(id));
      return l ? l.title : `OGŁOSZENIE #${id}`;
    }
    if (v === 'thread') {
      const t = det || threads.find(x => String(x.id) === String(id));
      return t ? t.title : `WĄTEK #${id}`;
    }
    if (v === 'person') return `@${id}`;
    return String(id || '');
  }

  function buildBreadcrumbs() {
    const start = { label: 'START', target: { view: 'home' } };
    if (view === 'home') return [{ label: 'START // KOKPIT', target: null }];
    if (view === 'catalog') {
      const subLabel = catalogType === 'device' ? 'URZĄDZENIA' : catalogType === 'guide' ? 'INSTRUKCJE' : 'KOMPONENTY';
      return [start, { label: 'KATALOG', target: { view: 'catalog', sub: { catalogType: 'component' } } }, { label: subLabel, target: null }];
    }
    if (view === 'component') {
      return [start, { label: 'KATALOG', target: { view: 'catalog', sub: { catalogType: 'component' } } }, { label: getEntityTitle('component', windowState.id), target: null }];
    }
    if (view === 'device') {
      return [start, { label: 'KATALOG', target: { view: 'catalog', sub: { catalogType: 'device' } } }, { label: getEntityTitle('device', windowState.id), target: null }];
    }
    if (view === 'guide') {
      return [start, { label: 'INSTRUKCJE', target: { view: 'catalog', sub: { catalogType: 'guide' } } }, { label: getEntityTitle('guide', windowState.id), target: null }];
    }
    if (view === 'stock') {
      if (stockMode === 'make') return [start, { label: 'ZAPAS', target: { view: 'stock', sub: { stockMode: 'items' } } }, { label: 'CO MOGĘ ZROBIĆ', target: null }];
      return [start, { label: 'MÓJ ZAPAS', target: null }];
    }
    if (view === 'market') {
      if (marketMode === 'map') return [start, { label: 'MARKET', target: { view: 'market', sub: { marketMode: 'list' } } }, { label: 'MAPA', target: null }];
      return [start, { label: 'MARKET', target: null }];
    }
    if (view === 'listing') {
      return [start, { label: 'MARKET', target: { view: 'market' } }, { label: getEntityTitle('listing', windowState.id), target: null }];
    }
    if (view === 'community' || view === 'chats') {
      const isChat = view === 'chats' || communityMode === 'chat';
      return [start, { label: 'SPOŁECZNOŚĆ', target: { view: 'community', sub: { communityMode: 'forum' } } }, { label: isChat ? 'CZAT' : 'FORUM', target: null }];
    }
    if (view === 'thread') {
      return [start, { label: 'SPOŁECZNOŚĆ', target: { view: 'community', sub: { communityMode: 'forum' } } }, { label: getEntityTitle('thread', windowState.id), target: null }];
    }
    if (view === 'person') {
      return [start, { label: 'SPOŁECZNOŚĆ', target: { view: 'community', sub: { communityMode: 'chat' } } }, { label: getEntityTitle('person', windowState.id), target: null }];
    }
    if (view === 'conversation') return [start, { label: 'AI KACZKA // CZAT', target: null }];
    if (view === 'profile') return [start, { label: 'PROFIL', target: null }];
    if (view === 'settings' || view === 'start') return [start, { label: 'USTAWIENIA', target: null }];
    if (view === 'notifications') return [start, { label: 'POWIADOMIENIA', target: null }];
    if (view === 'form') {
      const parent = getParentRoute('form', formKind);
      const pLabel = formKind === 'component' ? 'KATALOG' : formKind === 'thread' ? 'SPOŁECZNOŚĆ' : 'MARKET';
      const fLabel = formKind === 'component' ? 'NOWY KOMPONENT' : formKind === 'thread' ? 'NOWY WĄTEK' : 'NOWE OGŁOSZENIE';
      return [start, { label: pLabel, target: parent }, { label: fLabel, target: null }];
    }
    return [start];
  }

  function saveCurrentScroll() {
    const mainEl = $('content');
    if (mainEl && navIndex >= 0 && navHistory[navIndex]) {
      navHistory[navIndex].scrollTop = mainEl.scrollTop;
    }
  }

  async function hydrateCurrentDetail() {
    if (!API.live || !windowState.id || !['component', 'device', 'listing', 'guide', 'thread'].includes(view)) return;
    const seq = ++navDetailSeq;
    const targetView = view;
    const targetId = windowState.id;
    const det = await API.getDetail(targetView, targetId).catch(() => null);
    if (det && seq === navDetailSeq && view === targetView && String(windowState.id) === String(targetId)) {
      activeDetail = det;
      render({ preserveScroll: true, skipAnim: true });
    }
  }

  function applyEntry(entry, { restoreScroll = false, focusMain = true } = {}) {
    view = entry.view;
    windowState.id = entry.id ?? null;
    if (entry.formKind !== undefined) formKind = entry.formKind;
    applySubState(entry.sub);
    const owner = getOwnerNav(view, formKind);
    if (['catalog', 'stock', 'market', 'community', 'profile'].includes(owner)) tab = owner;
    activeDetail = null;
    render({ restoreScrollTop: restoreScroll ? (entry.scrollTop || 0) : 0, focusMain });
    hydrateCurrentDetail();
  }

  function navigate(name, opts = {}) {
    const { id = null, sub = null, replace = false, formKind: nextFormKind } = opts;
    saveCurrentScroll();
    if (sub) applySubState(sub);
    if (nextFormKind !== undefined) formKind = nextFormKind;
    else if (name !== 'form') formKind = '';

    const nextEntry = {
      view: name,
      id: id !== undefined ? id : null,
      formKind: name === 'form' ? formKind : '',
      sub: snapshotSubState(),
      scrollTop: 0,
    };

    const currentEntry = navHistory[navIndex];
    const isDuplicate = currentEntry && routeKey(currentEntry) === routeKey(nextEntry);
    const hash = routeToHash(nextEntry);
    const replacingScanner = Boolean(history.state?.scanner);

    if (replace || isDuplicate || navIndex < 0) {
      if (navIndex < 0) {
        navHistory = [nextEntry];
        navIndex = 0;
      } else {
        navHistory[navIndex] = nextEntry;
      }
      try { history.replaceState({ navIdx: navIndex, scanner: false }, '', hash); } catch (_) {}
    } else {
      navHistory = navHistory.slice(0, navIndex + 1);
      navHistory.push(nextEntry);
      navIndex = navHistory.length - 1;
      try {
        if (replacingScanner) history.replaceState({ navIdx: navIndex, scanner: false }, '', hash);
        else history.pushState({ navIdx: navIndex, scanner: false }, '', hash);
      } catch (_) {}
    }

    applyEntry(nextEntry, { restoreScroll: false, focusMain: true });
  }

  // Kompatybilne wrappery dla całego kodu
  function go(name, props = {}) {
    navigate(name, { id: props.id ?? null, sub: props.sub || null, replace: Boolean(props.replace) });
  }
  function home() {
    if (view !== 'home') navigate('home');
    else render({ preserveScroll: true, skipAnim: true });
  }
  function switchTab(name) {
    tab = name;
    navigate(name, { id: null });
  }
  function back() {
    const overlay = $('duck-scanner-overlay');
    if (overlay && overlay.classList.contains('open')) {
      closeDuckScanner();
      return;
    }
    if (navIndex > 0) {
      saveCurrentScroll();
      history.back();
      return;
    }
    const parent = getParentRoute(view, formKind);
    if (parent) {
      navigate(parent.view, { id: parent.id ?? null, sub: parent.sub || null });
    }
  }
  function forward() {
    if (navIndex < navHistory.length - 1) {
      saveCurrentScroll();
      history.forward();
    }
  }

  window.addEventListener('popstate', e => {
    const overlay = $('duck-scanner-overlay');
    const st = e.state;
    // Jeśli zamykamy nakładkę skanera przyciskiem Wstecz przeglądarki
    if (overlay && overlay.classList.contains('open') && !st?.scanner) {
      closeDuckScanner(true);
      return;
    }
    if (st?.scanner) {
      openDuckScanner(true);
      return;
    }
    if (st && typeof st.navIdx === 'number' && navHistory[st.navIdx]) {
      saveCurrentScroll();
      navIndex = st.navIdx;
      applyEntry(navHistory[navIndex], { restoreScroll: true, focusMain: false });
      return;
    }
    // Ręczna zmiana hasha w pasku adresu
    const parsed = parseHashRoute(location.hash);
    navigate(parsed.view, { id: parsed.id, formKind: parsed.formKind, sub: parsed.sub, replace: true });
  });

  // ── Synchronizacja HUD kokpitu (Topbar + Subbar Wstecz/Dalej + Breadcrumbs + Sidebar) ──
  function syncDesktopHud() {
    const liveEl = $('desk-live-badge');
    if (liveEl) {
      if (!online) { liveEl.textContent = '◆ OFFLINE'; liveEl.className = 'desk-live off'; }
      else if (API.live) { liveEl.textContent = `■ API LIVE · VLM:${API.vlmStatus.enabled ? 'ON' : 'OFF'}`; liveEl.className = 'desk-live'; }
      else { liveEl.textContent = '▲ SEED DB (LOKALNIE)'; liveEl.className = 'desk-live seed'; }
    }
    const uEl = $('desk-user-badge');
    if (uEl) uEl.textContent = `USER: ${(user || 'GOŚĆ').toUpperCase()}`;
    const kl = $('kpi-listings'); if (kl) kl.textContent = listings.filter(l => l.is_active !== false).length;
    const ks = $('kpi-stock');    if (ks) ks.textContent = inventory.length;

    const ownerNav = getOwnerNav(view, formKind);
    document.querySelectorAll('[data-desk-nav]').forEach(b => {
      const target = b.dataset.deskNav;
      const isActive = target === ownerNav;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    // Przyciski Wstecz / Dalej w subbarze
    const backBtn = $('desk-nav-back');
    const fwdBtn = $('desk-nav-fwd');
    const canGoBack = navIndex > 0 || Boolean(getParentRoute(view, formKind));
    const canGoFwd = navIndex >= 0 && navIndex < navHistory.length - 1;
    if (backBtn) {
      backBtn.disabled = !canGoBack;
      backBtn.title = navIndex > 0 ? 'Wstecz do poprzedniego ekranu (Alt+←)' : (canGoBack ? 'Wróć do sekcji nadrzędnej (Alt+←)' : 'Jesteś na początku historii');
    }
    if (fwdBtn) fwdBtn.disabled = !canGoFwd;

    // Okruszki hierarchiczne (Breadcrumbs) + tytuł karty przeglądarki
    currentBreadcrumbs = buildBreadcrumbs();
    const bcEl = $('desk-breadcrumbs');
    if (bcEl) {
      bcEl.innerHTML = currentBreadcrumbs.map((c, idx) => {
        const sep = idx > 0 ? '<span class="desk-crumb-sep" aria-hidden="true">/</span>' : '';
        if (c.target) {
          return `${sep}<button type="button" class="desk-crumb-link" data-crumb-idx="${idx}">${safe(c.label)}</button>`;
        }
        return `${sep}<span class="desk-crumb-current" aria-current="page">${safe(c.label)}</span>`;
      }).join('');
    }
    const lastCrumb = currentBreadcrumbs[currentBreadcrumbs.length - 1]?.label || 'START';
    document.title = view === 'home' ? 'NOSTROMO // ELEKTROŚWIADOMOŚĆ' : `${lastCrumb} // NOSTROMO`;

    const hintEl = $('desk-nav-hint');
    if (hintEl) {
      hintEl.textContent = ['component', 'device', 'listing', 'guide', 'thread', 'person', 'form', 'conversation'].includes(view)
        ? 'ESC: WRÓĆ · ALT+← / →'
        : 'ALT+← WSTECZ · ALT+→ DALEJ';
    }

    // Dynamiczne klikalne alerty w prawym panelu z prawdziwych ogłoszeń
    const alertsBox = $('sidebar-alerts');
    if (alertsBox) {
      const activeTop = listings.filter(l => l.is_active !== false).slice(0, 3);
      alertsBox.innerHTML = activeTop.map(l => {
        const cls = l.type === 'give' ? 'ok' : (l.type === 'seek' ? 'warn' : '');
        const glyph = l.type === 'give' ? '■ ODDAM' : l.type === 'seek' ? '◆ SZUKAM' : l.type === 'trade' ? '▲ WYMIANA' : '■ SPRZEDAM';
        return `<button type="button" class="side-alert ${cls}" data-open="listing" data-id="${safe(l.id)}">
          <b>${glyph} · ${safe(formatPrice(l.price, l.type))}</b>
          ${safe(l.title)} (${safe(l.seller?.username || 'użytkownik')}) →
        </button>`;
      }).join('') || '<div class="side-alert"><b>○ BRAK OGŁOSZEŃ</b>Dodaj pierwsze ogłoszenie do bazy.</div>';
    }
  }

  // ── Odświeżenie danych z prawdziwego backendu ──
  async function syncFromBackend(showNotice = false) {
    const connected = await API.checkConnection();
    const data = await API.loadAll(user);
    users = data.users;
    components = data.components;
    componentsTotal = data.componentsTotal ?? data.components.length;
    devices = data.devices;
    devicesTotal = data.devicesTotal ?? data.devices.length;
    listings = data.listings;
    inventory = data.inventory;
    instructions = data.instructions;
    threads = data.threads;
    if (showNotice) {
      toast(connected
        ? `Połączono z backendem: ${API.serverInfo.name} (v${API.serverInfo.version})`
        : 'Backend niedostępny — pracujesz na pełnych danych z db/seed_*.sql.');
    }
    render({ preserveScroll: true, skipAnim: true });
    hydrateCurrentDetail();
  }

  // =========================================================================
  // WIDOKI APLIKACJI
  // =========================================================================
  function heading(title, desc = '') {
    return `<h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}`;
  }
  function card(target, id, img, title, sub, extra = '', rankHtml = '') {
    return `<button type="button" class="card card-button canva-card" data-open="${target}" data-id="${safe(id)}">
      <div class="row">
        <img class="thumb" src="${img}" alt="${safe(title)}" loading="lazy">
        <div>
          <div class="card-title">${safe(title)}</div>
          <div class="meta">${safe(sub)}</div>
          ${rankHtml}
          ${extra ? `<div class="meta">${extra}</div>` : ''}
        </div>
      </div>
    </button>`;
  }

  function homePage() {
    return `${heading('Witaj w warsztacie', 'Drugie życie elektroniki — prawdziwa baza komponentów, wycena AI i lokalny market.')}
      <form id="home-search-form" class="home-search" role="search">
        <i data-lucide="search" aria-hidden="true"></i>
        <input id="home-search-input" class="canva-input" type="search" placeholder="Wpisz oznaczenie, nazwę lub model (np. NE555, ESP32, Fairphone)…">
        <button class="canva-button" type="submit">Szukaj</button>
      </form>
      <div class="desk-home-grid">
        <button id="duck-home" class="duck-tile canva-button" type="button" data-open="conversation" data-id="AI Kaczka">
          <img src="assets/duck/idle_closed.png" alt="AI Kaczka" style="width:96px;height:96px;object-fit:contain">
          <strong>AI Kaczka — Asystent Złomiarza</strong>
          <small>KWA! POMOGĘ ROZPOZNAĆ URZĄDZENIE I WARTOŚCIOWE CZĘŚCI (${API.live && API.assistantStatus.enabled ? 'ASYSTENT AI ONLINE' : 'ASYSTENT AI NIEDOSTĘPNY'})</small>
        </button>
        <button id="photo-home" class="btn photo-home canva-button" type="button" data-action="open-duck-scanner">
          <i data-lucide="camera"></i>
          <span>Zrób / wgraj zdjęcie (Skan AI + Wycena)</span>
          <small style="font-size:12px;color:var(--muted);font-weight:400">PRAWDZIWY UPLOAD → VLM / OCR → ANIMACJA KACZKI I WORKA</small>
        </button>
      </div>`;
  }

  function catalogPage() {
    if (catalogType === 'guide') {
      return `${heading('Katalog — Instrukcje', 'Instrukcje napraw i odzysku elektroniki z bazy danych.')}
        <div class="chips">
          <button class="chip" type="button" data-action="type-component">Komponenty (${components.length})</button>
          <button class="chip" type="button" data-action="type-device">Urządzenia (${devices.length})</button>
          <button class="chip active" type="button" data-action="type-guide">Instrukcje (${instructions.length})</button>
        </div>
        <div class="canva-list">
          ${instructions.map(g => `<button type="button" class="card card-button" data-open="guide" data-id="${safe(g.id)}">
            <div class="card-title">${safe(g.title)}</div>
            <div class="meta">Autor: ${safe(g.author?.username || 'system')} · ${(g.components?.length || g.component_count || 0)} komponentów</div>
          </button>`).join('') || '<p>Brak instrukcji.</p>'}
        </div>`;
    }

    const isComp = catalogType === 'component';
    const raw = isComp ? components : devices;
    const cats = ['Wszystkie', ...new Set(raw.map(x => x.category || 'Inne'))];
    const filtered = raw.filter(x => {
      const catOk = category === 'Wszystkie' || (x.category || 'Inne') === category;
      const verOk = !verifiedOnly || x.trust_rank === 'Zweryfikowane' || x.trust_rank === 'Zaufane';
      const hay = [x.name, x.part_number, x.manufacturer, x.model, x.category, x.trade, x.ean].join(' ').toLowerCase();
      return catOk && verOk && hay.includes(search.toLowerCase());
    });

    return `${heading('Katalog', 'Odzyskuj wiedzę. Szukaj po oznaczeniu, nazwie, producencie, modelu lub EAN.')}
      <label class="field" for="catalog-search">Szukaj w katalogu</label>
      <input id="catalog-search" class="input" type="search" value="${safe(search)}" placeholder="np. NE555, ESP32, Fairphone, STM32…">
      <div class="chips">
        <button class="chip ${isComp ? 'active' : ''}" data-action="type-component">Komponenty (${componentsTotal.toLocaleString('pl-PL')})</button>
        <button class="chip ${!isComp ? 'active' : ''}" data-action="type-device">Urządzenia (${devicesTotal.toLocaleString('pl-PL')})</button>
        <button class="chip" data-action="type-guide">Instrukcje (${instructions.length})</button>
      </div>
      <div class="row" style="flex-wrap:wrap">
        <div>
          <label class="field" for="category-filter">Kategoria</label>
          <select id="category-filter">${cats.map(c => `<option ${c === category ? 'selected' : ''}>${safe(c)}</option>`).join('')}</select>
        </div>
        <label class="toggle" style="margin-top:26px">
          <input id="verified-filter" type="checkbox" ${verifiedOnly ? 'checked' : ''}> Tylko Zaufane / Zweryfikowane
        </label>
      </div>
      <div class="actions">
        <button type="button" class="btn secondary" data-action="add-component">Dodaj komponent</button>
        <button type="button" class="btn secondary" data-action="open-duck-scanner">Skan AI zdjęcia</button>
      </div>
      <p class="small">${filtered.length} wyników · źródło: ${API.live ? 'MariaDB (Live API)' : 'db/seed_*.sql (Lokalnie)'}</p>
      <div class="canva-list">
        ${filtered.map(x => {
          const title = isComp ? x.name : `${x.manufacturer} ${x.model}`;
          const sub = isComp ? `${x.part_number} · ${x.manufacturer || '—'}` : `${x.category || 'Urządzenie'} · ${x.model}`;
          const med = x.median_price ? `Mediana: ~${x.median_price} zł` : (x.category || '');
          return card(isComp ? 'component' : 'device', x.id, x.img || (isComp ? API.photos.chip : API.photos.laptop), title, sub, med, trustBadge(x.trust_rank, x.trust_points));
        }).join('') || '<div class="notice">Brak pasujących wpisów.</div>'}
      </div>`;
  }

  function detailPage(type, id) {
    const isComp = type === 'component';
    const obj = (activeDetail && String(activeDetail.id) === String(id)) ? activeDetail : (isComp ? findComponent(id) : findDevice(id));
    if (!obj) return `<div class="notice">Ładowanie pozycji #${safe(id)}...</div>`;
    const title = isComp ? obj.name : `${obj.manufacturer} ${obj.model}`;
    const relListings = listings.filter(l => isComp ? String(l.component_id) === String(id) : String(l.device_id) === String(id));
    const apiMed = obj.prices?.find(p => p.period === 'all')?.median_price ?? obj.prices?.[0]?.median_price;
    const medPrice = apiMed != null ? `${apiMed} zł` : (obj.median_price != null ? `${obj.median_price} zł` : `~${API.estimateCategoryPrice(obj.category, title)} zł (szac.)`);
    const heroSrc = (obj.images?.length && API.live) ? `${API.baseUrl}/api/images/${obj.images[0].id}` : (obj.img || (isComp ? API.photos.chip : API.photos.laptop));

    return `${heading(safe(title))}
      <img class="heroimg" src="${heroSrc}" alt="${safe(title)}">
      <div style="margin:10px 0">${trustBadge(obj.trust_rank, obj.trust_points)}</div>
      <div class="card">
        <div class="listline">Producent: <strong>${safe(obj.manufacturer || '—')}</strong></div>
        ${isComp
          ? `<div class="listline">Oznaczenie (part_number): <strong>${safe(obj.part_number || '—')}</strong></div>`
          : `<div class="listline">Model: <strong>${safe(obj.model || '—')}</strong></div>`}
        <div class="listline">Kategoria: <strong>${safe(obj.category || 'Inne')}</strong></div>
        <div class="listline">Wycena rynkowa (mediana): <strong style="color:var(--accent)">${safe(medPrice)}</strong></div>
        <p>${safe(obj.description || 'Opis czeka na uzupełnienie przez społeczność.')}</p>
      </div>
      ${obj.manufacturer_doc_url ? `<h2>Dokumentacja</h2><div class="card"><a href="${safe(obj.manufacturer_doc_url)}" target="_blank" rel="noopener" style="color:var(--accent)">Dokumentacja producenta (PDF / Datasheet) ↗</a></div>` : ''}
      <h2>Aktywne ogłoszenia (${relListings.length})</h2>
      <div class="canva-list">
        ${relListings.map(l => card('listing', l.id, listingImg(l), l.title, `${API.TYPE_PL[l.type] || l.type} · ${l.seller?.username || ''}`, formatPrice(l.price, l.type), trustBadge(l.trust_rank, l.trust_points))).join('') || '<p>Brak aktywnych ogłoszeń dla tej pozycji.</p>'}
      </div>
      <div class="actions">
        <button type="button" class="btn" data-action="stock-add" data-kind="${type}" data-id="${safe(id)}">Dodaj do zapasu</button>
        <button type="button" class="btn secondary" data-action="listing-from" data-kind="${type}" data-id="${safe(id)}">Wystaw ogłoszenie</button>
        <button type="button" class="btn secondary" data-action="vote" data-kind="${type}" data-id="${safe(id)}">Potwierdzam (+głos)</button>
      </div>`;
  }

  function stockPage() {
    if (stockMode === 'make') {
      return `${heading('Co mogę zrobić', 'Instrukcje dopasowane do Twoich części w zapasie.')}
        <div class="chips">
          <button class="chip" data-action="stock-items">Mój zapas (${inventory.length})</button>
          <button class="chip active">Co mogę zrobić</button>
        </div>
        <div class="canva-list">
          ${instructions.map(g => {
            const req = g.components || [];
            const owned = req.filter(rc => inventory.some(s => String(s.component?.id) === String(rc.component_id))).length;
            return `<button class="card card-button" data-open="guide" data-id="${safe(g.id)}">
              <div class="card-title">${safe(g.title)}</div>
              <div class="meta">Posiadasz: ${owned} z ${Math.max(1, req.length)} wymaganych komponentów</div>
            </button>`;
          }).join('')}
        </div>`;
    }
    return `${heading('Mój zapas', `Zapas użytkownika ${user}: części luzem i całe urządzenia.`)}
      <div class="chips">
        <button class="chip active">Mój zapas (${inventory.length})</button>
        <button class="chip" data-action="stock-make">Co mogę zrobić</button>
      </div>
      <div class="actions">
        <button type="button" class="btn" data-action="open-duck-scanner">Skan AI ze zdjęcia</button>
        <button type="button" class="btn secondary" data-action="add-listing">Wystaw z zapasu</button>
      </div>
      <div class="canva-list">
        ${inventory.map(s => {
          const name = s.component ? `${s.component.name} (${s.component.part_number})` : s.device ? `${s.device.manufacturer} ${s.device.model}` : `Pozycja #${s.id}`;
          return `<div class="card">
            <div class="card-title">${safe(name)}</div>
            <div class="meta">Ilość: ${s.quantity} szt. · Usterki: ${(s.faults || []).length} · ${s.is_public ? '■ Publiczna' : '○ Prywatna'}</div>
            ${(s.faults || []).map(f => `<span class="tag warn">◆ ${safe(f.description)}</span>`).join('')}
          </div>`;
        }).join('') || '<div class="notice">Twój zapas jest pusty.</div>'}
      </div>`;
  }

  function marketPage() {
    const filtered = listings.filter(l => {
      if (l.is_active === false) return false;
      const typeMatch = marketType === 'wszystkie' || API.TYPE_PL[l.type] === marketType || l.type === marketType;
      const itemMatch = marketItem === 'wszystkie' || (marketItem === 'komponent' ? Boolean(l.component_id) : Boolean(l.device_id));
      return typeMatch && itemMatch;
    });

    return `${heading('Market', 'Ogłoszenia społeczności Elektroświadomość (oddam / sprzedam / wymienię / szukam).')}
      <div class="chips">
        ${['wszystkie', 'oddam', 'sprzedam', 'wymienię', 'szukam'].map(t => `<button class="chip ${marketType === t ? 'active' : ''}" data-market-type="${t}">${t}</button>`).join('')}
      </div>
      <div class="actions">
        <button type="button" class="btn ${marketMode === 'list' ? '' : 'muted'}" data-action="market-list">Lista (${filtered.length})</button>
        <button type="button" class="btn ${marketMode === 'map' ? '' : 'muted'}" data-action="market-map">Mapa</button>
        <button type="button" class="btn secondary" data-action="add-listing">+ Dodaj ogłoszenie</button>
        <button type="button" class="btn secondary" data-action="open-duck-scanner">📷 Wycena ze zdjęcia</button>
      </div>
      ${marketMode === 'map'
        ? `<div id="market-map" class="map" aria-label="Mapa ogłoszeń"></div><p class="small">Kliknij pinezkę, aby otworzyć ogłoszenie.</p>`
        : `<div class="canva-list">
            ${filtered.map(l => card('listing', l.id, listingImg(l), l.title, `${(API.TYPE_PL[l.type] || l.type).toUpperCase()} · ${l.seller?.username || 'użytkownik'} (lvl ${l.seller?.level || 1})`, `${formatPrice(l.price, l.type)}${l.place ? ' · ' + l.place : ''}`, trustBadge(l.trust_rank, l.trust_points))).join('') || '<div class="notice">Brak ogłoszeń dla wybranego filtra.</div>'}
          </div>`}`;
  }

  function listingDetailPage(id) {
    const l = (activeDetail && String(activeDetail.id) === String(id)) ? activeDetail : listings.find(x => String(x.id) === String(id));
    if (!l) return `<div class="notice">Nie znaleziono ogłoszenia #${safe(id)}.</div>`;
    const linked = l.component_id ? findComponent(l.component_id) : (l.device_id ? findDevice(l.device_id) : null);
    const medVal = l.medians?.all?.median_price ?? linked?.median_price;
    return `${heading(safe(l.title))}
      <img class="heroimg" src="${listingImg(l)}" alt="${safe(l.title)}">
      <div style="margin:10px 0">${trustBadge(l.trust_rank, l.trust_points)} <span class="tag">${safe((API.TYPE_PL[l.type] || l.type).toUpperCase())}</span></div>
      <div class="card">
        <p>${safe(l.description || 'Brak dodatkowego opisu.')}</p>
        <div class="listline">Cena: <strong style="color:var(--accent)">${safe(formatPrice(l.price, l.type))}</strong>${medVal != null ? ` · mediana z bazy: ${medVal} zł` : ''}</div>
        <div class="listline">Wystawiający: <strong>${safe(l.seller?.username || '—')}</strong> (Poziom ${l.seller?.level || 1})</div>
        <div class="listline">Lokalizacja: ${safe(l.place || (l.latitude ? `${l.latitude.toFixed(3)}, ${l.longitude.toFixed(3)}` : 'Polska'))}</div>
        <div class="listline">Usterki: ${(l.faults || []).map(f => safe(f.description)).join(', ') || 'Brak zgłoszonych usterek'}</div>
      </div>
      ${l.latitude && l.longitude ? '<div id="listing-map" class="map" style="height:200px"></div>' : ''}
      ${linked ? `<button type="button" class="card card-button" data-open="${l.component_id ? 'component' : 'device'}" data-id="${safe(linked.id)}">Przedmiot w katalogu: <strong>${safe(linked.name || `${linked.manufacturer} ${linked.model}`)}</strong> →</button>` : ''}
      <div class="actions">
        <button type="button" class="btn" data-action="vote" data-kind="listing" data-id="${safe(l.id)}">Potwierdzam (+głos)</button>
        <button type="button" class="btn secondary" data-open="conversation" data-id="AI Kaczka">Zapytaj AI Kaczkę</button>
      </div>`;
  }

  function communityPage() {
    if (communityMode === 'chat') return chatsListPage();
    return `${heading('Społeczność — Forum', 'Dyskusje techniczne, diagnostyka i porady warsztatowe.')}
      <div class="chips">
        <button class="chip active" data-action="community-forum">Forum (${threads.length})</button>
        <button class="chip" data-action="community-chat">Czat / AI Kaczka</button>
      </div>
      <div class="actions">
        <button type="button" class="btn" data-action="add-thread">+ Nowy wątek</button>
      </div>
      <div class="canva-list">
        ${threads.map(t => `<button type="button" class="card card-button" data-open="thread" data-id="${safe(t.id)}">
          <div class="card-title">${safe(t.title)}</div>
          <div class="meta">Autor: ${safe(t.author)} · ${t.reply_count ?? Math.max(0, (t.posts?.length || 1) - 1)} odpowiedzi</div>
        </button>`).join('')}
      </div>`;
  }

  function chatsListPage() {
    return `${heading('Czaty warsztatowe', 'Rozmawiaj z AI Kaczką (rozpoznawanie urządzeń i części) lub innymi złomiarzami.')}
      <div class="chips">
        <button class="chip" data-action="community-forum">Forum</button>
        <button class="chip active" data-action="community-chat">Czat / AI Kaczka</button>
      </div>
      <div class="canva-list">
        <button class="card card-button" style="border-color:var(--accent)" data-open="conversation" data-id="AI Kaczka">
          <div class="chat-row">
            <img src="assets/duck/idle_closed.png" alt="AI Kaczka" style="width:52px;height:52px;object-fit:contain;border:1px solid var(--accent);background:var(--bg)">
            <div>
              <div class="card-title" style="color:var(--accent)">AI Kaczka (Asystent LLM)</div>
              <div class="meta">Witaj, naczelny złomiarzu. Czego dzisiaj szukasz?</div>
            </div>
          </div>
        </button>
        ${users.filter(u => u.username !== user).slice(0, 4).map(u => `<button class="card card-button" data-open="person" data-id="${safe(u.username)}">
          <div class="chat-row">
            <span class="chat-avatar">✦</span>
            <div>
              <div class="card-title">${safe(u.username)}</div>
              <div class="meta">Poziom ${u.level} · ${u.points} pkt</div>
            </div>
          </div>
        </button>`).join('')}
      </div>`;
  }

  // =========================================================================
  // ZINTEGROWANY ANIMOWANY CZAT Z AI KACZKĄ (z duck-demo/chat.html + REAL API)
  // =========================================================================
  // Czy asystent AI może odpowiadać (wymaga serwera z włączonym LLM)
  function duckAssistantState() {
    if (!API.live) return { ok: false, status: '◆ ASYSTENT AI NIEDOSTĘPNY · BRAK SERWERA', text: 'Brak połączenia z serwerem. Asystent AI działa tylko online.' };
    if (!API.assistantStatus.enabled) return { ok: false, status: '◆ ASYSTENT AI NIEDOSTĘPNY NA TYM SERWERZE', text: 'Asystent AI jest wyłączony na tym serwerze (LLM nieaktywny).' };
    return { ok: true, status: '■ ASYSTENT AI GOTOWY', text: '' };
  }

  // Jednoznaczny komunikat błędu (nie jest odpowiedzią modelu i nie trafia do historii)
  function duckErrorText(err) {
    const wait = err?.retryAfter;
    if (err?.code === 'offline' || err?.name === 'TypeError') return 'Brak połączenia z serwerem. Asystent AI działa tylko online.';
    if (err?.code === 'assistant_disabled') return 'Asystent AI jest wyłączony na tym serwerze.';
    if (err?.name === 'AbortError' || err?.status === 504) return 'Model AI nie odpowiedział na czas. Zadaj pytanie jeszcze raz.';
    if (err?.status === 429) return `Za dużo pytań w krótkim czasie. ${wait ? `Odczekaj ok. ${wait} s` : 'Odczekaj chwilę'} i spróbuj ponownie.`;
    if (err?.status === 503) return `Asystent AI jest teraz zajęty. Spróbuj ponownie za ${wait ? `ok. ${wait} s` : 'kilka sekund'}.`;
    if (err?.status === 502) return 'Błąd po stronie dostawcy modelu AI. Spróbuj ponownie za chwilę.';
    if ([401, 404, 422].includes(err?.status) && err?.message) return err.message;
    return `Nie udało się uzyskać odpowiedzi (${err?.status ? `HTTP ${err.status}` : (err?.message || 'nieznany błąd')}).`;
  }

  function duckChatAvailabilityUi() {
    const st = duckAssistantState();
    const statusEl = $('dc-status'), inp = $('duck-chat-input'), sendBtn = $('duck-chat-send');
    if (statusEl && !duckChatBusy) statusEl.textContent = st.status;
    if (inp) {
      inp.disabled = !st.ok;
      inp.placeholder = st.ok
        ? 'Zapytaj, co to za urządzenie lub część, co warto odzyskać, co zbudować, jak bezpiecznie rozebrać (Enter)...'
        : `${st.text} Czat jest wyłączony.`;
    }
    if (sendBtn) sendBtn.disabled = !st.ok || duckChatBusy;
    document.querySelectorAll('[data-duck-q]').forEach(b => { b.disabled = !st.ok; });
  }

  function duckConversationPage() {
    const st = duckAssistantState();
    return `
      <div class="between" style="margin-bottom:10px">
        <h1 style="margin:0;border:0;padding:0">AI KACZKA // CZAT ZŁOMIARZA</h1>
        <button type="button" class="btn secondary" data-action="reset-duck-chat">Nowa rozmowa</button>
      </div>
      <div class="duck-chat-layout">
        <aside class="duck-chat-stage">
          <div class="duck-chat-status" id="dc-status">${safe(st.status)}</div>
          <div class="duck-chat-frame" id="dc-frame">
            <img id="dc-sprite" src="assets/duck/idle_closed.png" alt="Kaczka AI">
          </div>
          <div class="card" style="margin:0;padding:10px;width:100%;font-size:12px" id="dc-bubble">
            &gt; ${st.ok ? 'Pomogę rozpoznać urządzenie i wartościowe części, podpowiem, co odzyskać, co z tego zbudować i jak robić to bezpiecznie.' : safe(st.text)}
          </div>
          <button type="button" class="btn" style="width:100%" data-action="open-duck-scanner">📷 Skanuj zdjęcie + Wycena</button>
        </aside>

        <section class="duck-chat-thread-box">
          <div class="duck-chat-messages" id="dc-messages"></div>
          <div class="duck-chat-composer">
            <div class="chips" style="margin:0">
              <button type="button" class="chip" data-duck-q="Z jakich urządzeń odzyskam ESP32 lub RP2040?">&gt; ESP32 / RP2040</button>
              <button type="button" class="chip" data-duck-q="Jakie wartościowe części są w starym routerze?">&gt; Co cennego w routerze?</button>
              <button type="button" class="chip" data-duck-q="Co mogę zbudować ze swojego zapasu?">&gt; Co mogę zrobić z zapasu?</button>
            </div>
            <form id="duck-chat-form" class="duck-chat-form">
              <input id="duck-chat-input" type="text" autocomplete="off" placeholder="">
              <button id="duck-chat-send" type="submit" class="btn">WYŚLIJ ↵</button>
            </form>
          </div>
        </section>
      </div>`;
  }

  function duckWarningsHtml(warnings) {
    if (!warnings?.length) return '';
    return `<div class="duck-warnings"><div class="duck-warnings-title">▲ UWAGA, BEZPIECZEŃSTWO</div>${warnings.map(w => `<div>◆ ${safe(w)}</div>`).join('')}</div>`;
  }
  function duckSourcesHtml(sources) {
    if (!sources?.length) return '';
    return `<div style="margin-top:6px">${sources.map(s => `<span class="tag good">■ ${safe(s.title)}</span>`).join('')}</div>`;
  }
  const DUCK_OFFERS_LABEL = '<div class="duck-offers-label">POWIĄZANE OGŁOSZENIA Z BAZY (dopasowane po słowach z pytania, nie od asystenta)</div>';

  function renderDuckChatTurns() {
    const box = $('dc-messages');
    if (!box) return;
    box.innerHTML = '';
    duckChatTurns.forEach(turn => {
      const div = document.createElement('div');
      const isErr = turn.kind === 'error';
      div.className = `duck-msg ${turn.role === 'user' ? 'mine' : ''} ${isErr ? 'error' : ''}`;
      const who = turn.role === 'user' ? `[ ${safe(user.toUpperCase())} ]` : (isErr ? '[ AI KACZKA · BŁĄD ]' : '[ AI KACZKA ]');
      div.innerHTML = `<div class="who">${who}</div><div class="txt">${safe(turn.text)}</div>`;
      div.innerHTML += duckWarningsHtml(turn.warnings) + duckSourcesHtml(turn.sources);
      if (turn.listings?.length) {
        div.innerHTML += DUCK_OFFERS_LABEL;
        const grid = document.createElement('div');
        grid.className = 'chat-offers-grid';
        turn.listings.forEach(item => {
          const c = document.createElement('div');
          c.className = 'chat-offer-card popped';
          c.innerHTML = buildOfferCardInner(item);
          grid.appendChild(c);
        });
        div.appendChild(grid);
      }
      box.appendChild(div);
    });
    box.scrollTop = box.scrollHeight;
    duckChatAvailabilityUi();
  }

  function buildOfferCardInner(item) {
    return `
      <img src="${safe(item.img)}" alt="${safe(item.title)}">
      <div class="chat-offer-body">
        <div class="card-title" style="font-size:13px">${safe(item.title)}</div>
        <div class="meta">${safe(item.typeLabel)} · @${safe(item.seller)}${item.place ? ` · ${safe(item.place)}` : ''}</div>
        <div class="chat-offer-price"><span>W OGŁOSZENIU</span><strong>${safe(item.priceText)}</strong></div>
        ${item.median != null ? `<div class="meta">Mediana z bazy: ${safe(item.median)} zł${item.salesCount ? ` (${safe(item.salesCount)} transakcji)` : ''}</div>` : ''}
        ${item.faultText ? `<div style="font-size:11px;color:var(--caution);font-weight:700">▲ Z USTERKĄ: ${safe(item.faultText)}</div>` : ''}
        <button type="button" class="btn secondary" style="width:100%;min-height:34px;padding:6px;margin-top:4px;font-size:11px" data-open="listing" data-id="${safe(item.id)}">OTWÓRZ OGŁOSZENIE →</button>
      </div>`;
  }

  function startDuckChatter() {
    stopDuckChatter();
    let flip = false;
    duckChatterTimer = setInterval(() => {
      const sp = $('dc-sprite');
      if (!sp) return stopDuckChatter();
      flip = !flip;
      sp.src = `assets/duck/${flip ? 'talk_open' : 'idle_closed'}.png`;
      sp.classList.toggle('bob', flip);
    }, 145);
  }
  function stopDuckChatter(pose = 'idle_closed') {
    if (duckChatterTimer) clearInterval(duckChatterTimer);
    duckChatterTimer = null;
    const sp = $('dc-sprite');
    if (sp) { sp.classList.remove('bob'); sp.src = `assets/duck/${pose}.png`; }
  }

  // Słowa zbyt ogólne, żeby uznać je za dopasowanie ogłoszenia
  const DUCK_STOPWORDS = new Set(['jak', 'jaki', 'jaka', 'jakie', 'czy', 'się', 'sie', 'mam', 'mój', 'moj', 'moje', 'mogę', 'moge', 'dla', 'jest', 'są', 'ten', 'ta', 'to', 'tej', 'tym', 'oraz', 'albo', 'lub', 'który', 'która', 'które', 'gdzie', 'można', 'mnie', 'swojego', 'swoje', 'mojego', 'zrobić', 'zbudować', 'co', 'z', 'ze', 'do', 'na', 'w', 'we', 'od', 'po', 'za', 'i', 'a', 'o', 'u']);

  // Ogłoszenia pokazywane pod odpowiedzią tylko przy realnym dopasowaniu słów (score > 0)
  async function matchRealListingsForQuery(query) {
    const words = [...new Set(query.toLowerCase().split(/[^\p{L}\p{N}]+/u))]
      .filter(w => w.length >= 3 && !DUCK_STOPWORDS.has(w));
    if (!words.length) return [];
    const active = listings.filter(l => l.is_active !== false);
    const scored = active.map(l => {
      const hay = `${l.title} ${l.description || ''} ${itemLabel(l)} ${l.seller?.username || ''} ${l.place || ''}`.toLowerCase();
      const score = words.filter(w => hay.includes(w)).length;
      return { l, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);

    return await Promise.all(scored.map(async ({ l }) => {
      let priceText;
      if (l.type === 'give') priceText = 'za darmo';
      else if (l.type === 'trade') priceText = 'wymiana';
      else if (l.type === 'seek') priceText = 'szukam';
      else priceText = l.price != null && l.price !== '' ? `${Number(l.price).toFixed(0)} zł` : 'cena nie podana';

      // Mediana tylko z prawdziwego API (bez seedowego zapasu), wyraźnie podpisana na karcie
      let median = null, salesCount = null;
      const itemType = l.component_id ? 'component' : (l.device_id ? 'device' : null);
      if (API.live && itemType) {
        const p = await API.req(`/api/prices/${itemType}/${l.component_id || l.device_id}`, { timeoutMs: 3000 }).catch(() => null);
        median = p?.medians?.all?.median_price ?? null;
        salesCount = p?.medians?.all?.sales_count ?? null;
      }
      const faults = (l.faults || []).map(f => f.description).filter(Boolean);
      return {
        id: l.id,
        title: l.title,
        typeLabel: (API.TYPE_PL[l.type] || l.type || '').toUpperCase(),
        seller: l.seller?.username || 'złomiarz',
        place: l.place || '',
        img: listingImg(l),
        priceText,
        median,
        salesCount,
        faultText: faults.length ? faults.join(', ') : ((l.faults || []).length ? 'tak' : ''),
      };
    }));
  }

  async function handleDuckChatSubmit(rawText, context = {}) {
    const query = rawText.trim();
    if (!query || duckChatBusy) return;

    const inp = $('duck-chat-input'), sendBtn = $('duck-chat-send');
    const frame = $('dc-frame'), statusEl = $('dc-status'), bubbleEl = $('dc-bubble');
    const box = $('dc-messages');
    if (!box) return;

    // Asystent niedostępny: jasny komunikat, nic nie trafia do historii
    const st = duckAssistantState();
    if (!st.ok) {
      duckChatTurns.push({ role: 'user', text: query });
      duckChatTurns.push({ role: 'assistant', kind: 'error', text: st.text });
      renderDuckChatTurns();
      return;
    }

    duckChatBusy = true;
    if (inp) inp.value = '';
    if (sendBtn) sendBtn.disabled = true;

    duckChatTurns.push({ role: 'user', text: query });
    renderDuckChatTurns();

    if (frame) frame.classList.add('scanning');
    if (statusEl) statusEl.textContent = '▲ ASYSTENT AI ANALIZUJE PYTANIE...';
    if (bubbleEl) bubbleEl.textContent = '> Kwa! Sprawdzam katalog części i instrukcje...';
    stopDuckChatter('gather');

    const thinking = document.createElement('div');
    thinking.className = 'duck-msg';
    thinking.innerHTML = `<div class="who">[ AI KACZKA ]</div><div>Kwa, myślę... sprawdzam katalog części i pytam model AI.</div>`;
    box.appendChild(thinking);
    box.scrollTop = box.scrollHeight;

    // Równolegle: /api/assistant/ask + powiązane ogłoszenia (tylko przy dopasowaniu słów)
    let llmResp = null, llmErr = null;
    const [, matchedOffers] = await Promise.all([
      API.askAssistant(query, duckChatHistory, user, true, context)
        .then(r => { llmResp = r; }, e => { llmErr = e; }),
      matchRealListingsForQuery(query).catch(() => []),
    ]);
    if (!llmErr && !llmResp?.answer) llmErr = new Error('Pusta odpowiedź serwera.');

    thinking.remove();
    if (frame) frame.classList.remove('scanning');

    if (llmErr) {
      if (llmErr.code === 'assistant_disabled') API.assistantStatus.enabled = false;
      duckChatTurns.push({ role: 'assistant', kind: 'error', text: duckErrorText(llmErr) });
      duckChatBusy = false;
      renderDuckChatTurns();
      stopDuckChatter('idle_closed');
      if (statusEl) statusEl.textContent = '◆ BŁĄD ASYSTENTA AI';
      if (bubbleEl) bubbleEl.textContent = '> Kwa... coś poszło nie tak, szczegóły w czacie.';
      if (inp && !inp.disabled) inp.focus();
      return;
    }

    const answerText = llmResp.answer;
    // Do historii tylko prawdziwa para pytanie/odpowiedź modelu (naprzemienne role, koniec na assistant)
    duckChatHistory.push({ role: 'user', content: query });
    duckChatHistory.push({ role: 'assistant', content: answerText });

    const newTurn = { role: 'assistant', text: answerText, listings: [], sources: llmResp.sources || [], warnings: llmResp.warnings || [] };
    duckChatTurns.push(newTurn);

    // Wypisuj odpowiedź z kłapiącym dziobem!
    const msgDiv = document.createElement('div');
    msgDiv.className = 'duck-msg';
    msgDiv.innerHTML = `<div class="who">[ AI KACZKA ${llmResp.model ? '· ' + safe(llmResp.model) : ''} ]</div><div class="txt"></div>`;
    box.appendChild(msgDiv);
    const txtEl = msgDiv.querySelector('.txt');

    if (statusEl) statusEl.textContent = '■ ODPOWIEDŹ ASYSTENTA AI';
    if (bubbleEl) bubbleEl.textContent = '> Kwa! Oto co wiem.';

    startDuckChatter();
    const step = answerText.length > 160 ? 4 : 2;
    for (let i = 0; i < answerText.length; i += step) {
      txtEl.textContent = answerText.slice(0, i + step);
      box.scrollTop = box.scrollHeight;
      await sleep(16);
    }
    txtEl.textContent = answerText;

    msgDiv.insertAdjacentHTML('beforeend', duckWarningsHtml(newTurn.warnings) + duckSourcesHtml(newTurn.sources));

    // Powiązane ogłoszenia: tylko przy realnym dopasowaniu, podpisane jako osobny blok
    newTurn.listings = matchedOffers;
    if (matchedOffers.length) {
      if (bubbleEl) bubbleEl.textContent = '> Pod odpowiedzią są też powiązane ogłoszenia z bazy.';
      msgDiv.insertAdjacentHTML('beforeend', DUCK_OFFERS_LABEL);
      const grid = document.createElement('div');
      grid.className = 'chat-offers-grid';
      msgDiv.appendChild(grid);
      const poses = ['point_tr', 'point_br', 'point_tl', 'point_tr'];
      for (let idx = 0; idx < matchedOffers.length; idx++) {
        const cardEl = document.createElement('div');
        cardEl.className = 'chat-offer-card';
        cardEl.innerHTML = buildOfferCardInner(matchedOffers[idx]);
        grid.appendChild(cardEl);
        stopDuckChatter(poses[idx % poses.length]);
        await sleep(70);
        cardEl.classList.add('popped');
        box.scrollTop = box.scrollHeight;
        await sleep(340);
      }
    }
    box.scrollTop = box.scrollHeight;

    stopDuckChatter('idle_closed');
    duckChatBusy = false;
    duckChatAvailabilityUi();
    if (inp && !inp.disabled) inp.focus();
  }

  function guideDetailPage(id) {
    const g = (activeDetail && String(activeDetail.id) === String(id)) ? activeDetail : instructions.find(x => String(x.id) === String(id));
    if (!g) return `<div class="notice">Ładowanie instrukcji #${safe(id)}...</div>`;
    const body = safe(g.content || '').replace(/^## (.+)$/gm, '<h3>$1</h3>').replace(/\n/g, '<br>');
    return `${heading(safe(g.title))}
      <p class="meta">Autor: <strong>${safe(g.author?.username || 'system')}</strong></p>
      <h2>Potrzebne komponenty</h2>
      <div class="card">
        ${(g.components || []).map(c => `<div class="listline between">
          <button type="button" data-open="component" data-id="${safe(c.component_id)}">${safe(c.name)} (${safe(c.part_number)}) × ${c.quantity}</button>
          <span class="tag ${inventory.some(s => String(s.component?.id) === String(c.component_id)) ? 'good' : 'warn'}">${inventory.some(s => String(s.component?.id) === String(c.component_id)) ? '■ MAM' : '▲ BRAKUJE'}</span>
        </div>`).join('') || '<p>Brak powiązanych komponentów.</p>'}
      </div>
      <h2>Instrukcja</h2>
      <div class="card">${body}</div>`;
  }

  function threadDetailPage(id) {
    const t = (activeDetail && String(activeDetail.id) === String(id)) ? activeDetail : threads.find(x => String(x.id) === String(id));
    if (!t) return `<div class="notice">Ładowanie wątku #${safe(id)}...</div>`;
    return `${heading(safe(t.title))}
      ${(t.posts || []).map(p => `<div class="card">
        <div class="between"><strong>${safe(p.author)}</strong><span class="tag">LVL ${p.author_level || 1}</span></div>
        <p>${safe(p.content)}</p>
      </div>`).join('')}
      <form id="reply-form" class="card">
        <label class="field" for="reply-text">Twoja odpowiedź</label>
        <textarea id="reply-text" required placeholder="Napisz odpowiedź w wątku..."></textarea>
        <div class="actions"><button type="submit" class="btn">Dodaj odpowiedź</button></div>
      </form>`;
  }

  function profilePage() {
    const me = users.find(u => u.username === user) || { username: user, points: 100, level: 2, email: `${user}@example.com` };
    const myListings = listings.filter(l => l.seller?.username === user);
    return `${heading('Mój profil')}
      <div class="card">
        <div class="profile-head">
          <img class="profile-avatar" src="https://images.pexels.com/photos/220453/pexels-photo-220453.jpeg?auto=compress&cs=tinysrgb&w=400&h=400&fit=crop" alt="Awatar">
          <div class="profile-info">
            <strong style="font-size:18px">${safe(me.username)}</strong>
            <div class="listline">Poziom: <strong>${me.level}</strong> · Punkty: <strong style="color:var(--accent)">${me.points}</strong></div>
            <div class="listline">Serwer API: <code>${safe(API.baseUrl)}</code> (${API.live ? '■ LIVE' : '▲ SEED'})</div>
          </div>
        </div>
      </div>
      <h2>Moje ogłoszenia (${myListings.length})</h2>
      <div class="canva-list">
        ${myListings.map(l => card('listing', l.id, listingImg(l), l.title, `${API.TYPE_PL[l.type] || l.type}`, formatPrice(l.price, l.type), trustBadge(l.trust_rank, l.trust_points))).join('') || '<p>Brak własnych ogłoszeń.</p>'}
      </div>
      <div class="actions">
        <button type="button" class="btn secondary" data-action="start">Zmień użytkownika / serwer</button>
      </div>`;
  }

  function personPage(username) {
    const u = users.find(x => x.username === username) || { username, level: 3, points: 250 };
    const theirListings = listings.filter(l => l.seller?.username === username);
    return `${heading('Profil: ' + safe(u.username))}
      <div class="card"><span class="tag good">POZIOM ${u.level}</span> <span class="tag">${u.points} PKT</span></div>
      <h2>Ogłoszenia użytkownika (${theirListings.length})</h2>
      <div class="canva-list">
        ${theirListings.map(l => card('listing', l.id, listingImg(l), l.title, API.TYPE_PL[l.type] || l.type, formatPrice(l.price, l.type))).join('') || '<p>Brak ogłoszeń.</p>'}
      </div>`;
  }

  function formPage() {
    if (formKind === 'listing') {
      const pre = editTarget || {};
      return `${heading('Dodaj ogłoszenie')}
        <form id="entity-form" data-kind="listing" class="card">
          <label class="field" for="f-type">Typ ogłoszenia</label>
          <select id="f-type" name="type">
            <option value="sell" ${pre.type === 'sell' ? 'selected' : ''}>sprzedam</option>
            <option value="give" ${pre.type === 'give' ? 'selected' : ''}>oddam</option>
            <option value="trade" ${pre.type === 'trade' ? 'selected' : ''}>wymienię</option>
            <option value="seek" ${pre.type === 'seek' ? 'selected' : ''}>szukam</option>
          </select>
          <label class="field" for="f-title">Tytuł ogłoszenia</label>
          <input id="f-title" name="title" class="input" required value="${safe(pre.title || '')}" placeholder="np. Pakiet odzyskanych komponentów PCB">
          <label class="field" for="f-price">Cena PLN (tylko dla „sprzedam”)</label>
          <input id="f-price" name="price" class="input" type="number" min="0" step="1" value="${safe(pre.price ?? '')}" placeholder="np. 120">
          <label class="field" for="f-body">Opis</label>
          <textarea id="f-body" name="body" placeholder="Opisz stan i listę elementów...">${safe(pre.description || '')}</textarea>
          <div class="actions">
            <button type="submit" class="btn">Opublikuj ogłoszenie</button>
            <button type="button" class="btn secondary" data-action="nav-back">← Anuluj / Wróć</button>
          </div>
        </form>`;
    }
    if (formKind === 'component') {
      return `${heading('Dodaj komponent do katalogu')}
        <form id="entity-form" data-kind="component" class="card">
          <label class="field" for="f-part">Oznaczenie (part_number)</label>
          <input id="f-part" name="part_number" class="input" required placeholder="np. LM7805CT">
          <label class="field" for="f-title">Nazwa</label>
          <input id="f-title" name="title" class="input" required placeholder="np. Stabilizator 5 V LM7805">
          <label class="field" for="f-maker">Producent</label>
          <input id="f-maker" name="manufacturer" class="input" placeholder="np. STMicroelectronics">
          <label class="field" for="f-cat">Kategoria</label>
          <input id="f-cat" name="category" class="input" value="Układy scalone">
          <label class="field" for="f-body">Opis</label>
          <textarea id="f-body" name="body"></textarea>
          <div class="actions">
            <button type="submit" class="btn">Dodaj komponent</button>
            <button type="button" class="btn secondary" data-action="nav-back">← Anuluj / Wróć</button>
          </div>
        </form>`;
    }
    return `${heading('Nowy wątek na forum')}
      <form id="entity-form" data-kind="thread" class="card">
        <label class="field" for="f-title">Tytuł wątku</label>
        <input id="f-title" name="title" class="input" required>
        <label class="field" for="f-body">Pierwszy post</label>
        <textarea id="f-body" name="body" required></textarea>
        <div class="actions">
          <button type="submit" class="btn">Utwórz wątek</button>
          <button type="button" class="btn secondary" data-action="nav-back">← Anuluj / Wróć</button>
        </div>
      </form>`;
  }

  function settingsPage() {
    return `${heading('Ustawienia')}
      <h2>Połączenie z backendem FastAPI / MariaDB</h2>
      <form id="server-form" class="card">
        <label class="field" for="server-address">Adres serwera API (np. http://localhost:8000)</label>
        <input id="server-address" class="input" type="url" required value="${safe(API.baseUrl)}">
        <div class="actions">
          <button type="submit" class="btn">Połącz i pobierz bazę</button>
        </div>
        <p class="small">Status: <strong>${API.live ? `■ POŁĄCZONO (${API.serverInfo.name})` : '▲ TRYB LOKALNY (SEED DB)'}</strong> · VLM OCR: <strong>${API.vlmStatus.enabled ? 'WŁĄCZONY' : 'WYŁĄCZONY'}</strong> · LLM Asystent: <strong>${API.assistantStatus.enabled ? 'WŁĄCZONY' : 'WYŁĄCZONY'}</strong></p>
      </form>
      <h2>Aktywny użytkownik (nagłówek X-User)</h2>
      <div class="canva-list">
        ${users.map(u => `<button type="button" class="card card-button" style="${u.username === user ? 'border-color:var(--accent)' : ''}" data-action="choose-user" data-id="${safe(u.username)}">
          <div class="card-title">${safe(u.username)} ${u.username === user ? '■ AKTYWNY' : ''}</div>
          <div class="meta">Poziom ${u.level} · ${u.points} pkt</div>
        </button>`).join('')}
      </div>
      <h2>Paleta kolorów (AWERNASA)</h2>
      <div class="card">
        <div class="palette-options">
          ${[
            ['dark', 'Nostromo', ['#13151c', '#20232e', '#ff963f', '#e2d2b9', '#9dc875']],
            ['phosphor', 'Phosphor CRT', ['#08110e', '#10251a', '#7fffc1', '#c9ffe3', '#86ffad']],
            ['mocha', 'Catppuccin Mocha', ['#1e1e2e', '#313244', '#89b4fa', '#cdd6f4', '#a6e3a1']],
            ['macchiato', 'Macchiato', ['#24273a', '#363a4f', '#8aadf4', '#cad3f5', '#a6da95']],
            ['frappe', 'Frappé', ['#303446', '#414559', '#8caaee', '#c6d0f5', '#a6d189']],
            ['latte', 'Latte', ['#eff1f5', '#ffffff', '#0045c5', '#282b3c', '#286b29']],
          ].map(([id, name, cols]) => `<button type="button" class="palette-choice" data-palette="${id}" aria-pressed="${theme === id}">
            <span class="swatches">${cols.map(c => `<i style="background:${c}"></i>`).join('')}</span>${name}
          </button>`).join('')}
        </div>
      </div>`;
  }

  function notificationsPage() {
    return `${heading('Powiadomienia', 'Bieżące zdarzenia z giełdy elektrośmieci.')}
      <div class="canva-list">
        ${listings.slice(0, 4).map(l => `<button type="button" class="card card-button notification-card" data-open="listing" data-id="${safe(l.id)}">
          <i data-lucide="package"></i>
          <div><strong>${safe(l.title)}</strong><p>${safe(l.seller?.username || '')} · ${safe(formatPrice(l.price, l.type))}</p></div>
        </button>`).join('')}
      </div>`;
  }

  // ── Główny render ──
  function render(opts = {}) {
    const { preserveScroll = false, restoreScrollTop = null, skipAnim = false, focusMain = false } = opts;
    stopDuckChatter();
    for (const name of ['phosphor', 'mocha', 'macchiato', 'frappe', 'latte']) {
      document.body.classList.toggle('theme-' + name, theme === name);
    }

    let html = '';
    if (view === 'home') html = homePage();
    else if (view === 'catalog') html = catalogPage();
    else if (view === 'stock') html = stockPage();
    else if (view === 'market') html = marketPage();
    else if (view === 'community') html = communityPage();
    else if (view === 'chats') html = chatsListPage();
    else if (view === 'conversation') html = duckConversationPage();
    else if (view === 'profile') html = profilePage();
    else if (view === 'settings' || view === 'start') html = settingsPage();
    else if (view === 'notifications') html = notificationsPage();
    else if (view === 'component' || view === 'device') html = detailPage(view, windowState.id);
    else if (view === 'listing') html = listingDetailPage(windowState.id);
    else if (view === 'guide') html = guideDetailPage(windowState.id);
    else if (view === 'thread') html = threadDetailPage(windowState.id);
    else if (view === 'person') html = personPage(windowState.id);
    else if (view === 'form') html = formPage();
    else html = homePage();

    const mainEl = $('content');
    const prevScroll = mainEl.scrollTop;
    mainEl.innerHTML = html;

    const targetScroll = preserveScroll ? prevScroll : (restoreScrollTop !== null ? restoreScrollTop : 0);
    mainEl.scrollTop = targetScroll;
    if (targetScroll > 0) {
      requestAnimationFrame(() => { mainEl.scrollTop = targetScroll; });
    }

    if (appMode === 'desktop' && !skipAnim) {
      mainEl.classList.remove('view-animate');
      void mainEl.offsetWidth;
      mainEl.classList.add('view-animate');
    }

    const canGoBack = navIndex > 0 || Boolean(getParentRoute(view, formKind));
    $('back').hidden = view === 'home' || !canGoBack;
    $('home').hidden = view === 'home';
    document.querySelectorAll('[data-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tab);
      b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    });
    syncDesktopHud();
    if (window.lucide) lucide.createIcons();

    if (focusMain) {
      const h1 = mainEl.querySelector('h1');
      if (h1) {
        h1.setAttribute('tabindex', '-1');
        h1.focus({ preventScroll: true });
      }
    }

    if (view === 'conversation') renderDuckChatTurns();
    if (view === 'market' && marketMode === 'map') setTimeout(() => makeMap('market-map', true), 20);
    if (view === 'listing') setTimeout(() => makeMap('listing-map', false), 20);
  }

  function makeMap(id, isMarket) {
    if (!$(id) || !window.L) return;
    if (map) { try { map.remove(); } catch (_) {} }
    const m = L.map(id, { scrollWheelZoom: false }).setView([51.9, 19.1], isMarket ? 6 : 12);
    m.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
    const pts = isMarket ? listings.filter(l => l.latitude && l.longitude) : [listings.find(l => String(l.id) === String(windowState.id))].filter(l => l && l.latitude);
    pts.forEach(l => {
      L.marker([Number(l.latitude), Number(l.longitude)]).addTo(m)
        .bindPopup(`<strong>${safe(l.title)}</strong><br>${safe(formatPrice(l.price, l.type))}<br><button type="button" data-map-open="${safe(l.id)}">Otwórz →</button>`);
    });
    if (!isMarket && pts[0]) m.setView([Number(pts[0].latitude), Number(pts[0].longitude)], 12);
    map = m;
  }

  // =========================================================================
  // PRAWDZIWY UPLOAD ZDJĘCIA → VLM OCR → BAZA CEN → ANIMACJA KACZKI I WORKA
  // =========================================================================
  let scanRunId = 0;
  let scScanType = 'pcb';
  let scTimers = [];

  function clearScTimers() { scTimers.forEach(clearInterval); scTimers = []; }

  function openDuckScanner(fromPopstate = false) {
    resetDuckScanner();
    const badge = $('sc-backend-badge');
    if (badge) {
      badge.textContent = (API.live && API.vlmStatus.enabled)
        ? '■ VLM + OCR AKTYWNY (/api/identification/identify) + BAZA CEN'
        : '▲ TRYB DEMO + LOKALNA WYCENA (URUCHOM BACKEND Z IDENTIFICATION_ENABLED=true DLA VLM)';
    }
    $('duck-scanner-overlay').classList.add('open');
    if (!fromPopstate && !history.state?.scanner) {
      try { history.pushState({ navIdx: navIndex, scanner: true }, '', '#/scanner'); } catch (_) {}
    }
  }

  function closeDuckScanner(fromPopstate = false) {
    scanRunId++;
    clearScTimers();
    const overlay = $('duck-scanner-overlay');
    const wasOpen = overlay && overlay.classList.contains('open');
    if (overlay) overlay.classList.remove('open');
    if (!fromPopstate && wasOpen && history.state?.scanner) {
      history.back();
    }
  }

  function resetDuckScanner() {
    scanRunId++;
    clearScTimers();
    lastScanSummary = null;
    lastScanFile = null;
    $('sc-dropzone').classList.remove('hidden');
    $('sc-upload-status').textContent = '';
    $('sc-main-photo').className = '';
    $('sc-scan-beam').classList.remove('scanning');
    $('sc-speech').className = '';
    $('sc-speech').textContent = '';
    const duck = $('sc-duck-actor');
    duck.className = '';
    duck.style.left = '118%';
    duck.style.opacity = '1';
    $('sc-duck-img').src = 'assets/duck/walk_0.png';
    $('sc-cards-layer').innerHTML = '';
    $('sc-extras-layer').innerHTML = '';
    $('sc-sack').className = '';
    $('sc-sack-count').textContent = '0';
    $('sc-interior').classList.remove('active');
  }

  function scSleep(ms, id) {
    return new Promise(res => setTimeout(() => res(id === scanRunId), ms));
  }

  async function runDuckValuationSequence(imageUrl, fileName, detectedParts, summaryNote, sourceLabel, matchedDevice = null) {
    const myRun = ++scanRunId;
    clearScTimers();

    // Sortuj od najcenniejszych -> Top 4 do narożników, reszta jako „pozostałe”
    const sorted = [...detectedParts].sort((a, b) => b.price - a.price);
    const top4 = sorted.slice(0, 4);
    const extras = sorted.slice(4);
    const totalVal = sorted.reduce((acc, x) => acc + Math.round(x.price), 0);
    lastScanSummary = { items: sorted, totalVal, summaryNote, fileName };

    // Pokaż zdjęcie na środku i wyłącz skan laserowy
    $('sc-photo-name').textContent = fileName.toUpperCase();
    $('sc-photo-count').textContent = `■ WYKRYTO ${sorted.length} SZT.`;
    $('sc-scan-beam').classList.remove('scanning');

    // AKT 2: Robotyczne wejście kaczki i przesunięcie zdjęcia na bok
    const duck = $('sc-duck-actor'), duckImg = $('sc-duck-img');
    let step = 0;
    const wt = setInterval(() => {
      duckImg.src = `assets/duck/walk_${step % 4}.png`;
      duck.classList.toggle('step-a', step % 2 === 0);
      duck.classList.toggle('step-b', step % 2 === 1);
      step++;
    }, 115);
    scTimers.push(wt);

    duck.style.left = '71%';
    if (!(await scSleep(900, myRun))) return;
    clearScTimers();
    duck.classList.remove('step-a', 'step-b');

    duckImg.src = 'assets/duck/push.png';
    duck.style.left = '56%';
    $('sc-main-photo').classList.add('pushed-aside');
    if (!(await scSleep(780, myRun))) return;

    duck.style.left = '51%';
    duckImg.src = 'assets/duck/idle_closed.png';

    // AKT 3: Dymek + 4 najcenniejsze komponenty wyskakują od scale(0)
    const speech = $('sc-speech');
    speech.textContent = 'Dzięki za zdjęcie. Oto kilka najcenniejszych komponentów, które na nim zauważyliśmy';
    speech.classList.remove('squawk');
    speech.classList.add('visible');

    for (let t = 0; t < 4; t++) {
      duckImg.src = `assets/duck/${t % 2 === 0 ? 'talk_open' : 'idle_closed'}.png`;
      if (!(await scSleep(155, myRun))) return;
    }

    const cardsLayer = $('sc-cards-layer');
    cardsLayer.innerHTML = '';
    const poses = ['point_tl', 'point_tr', 'point_bl', 'point_br'];

    top4.forEach((p, idx) => {
      const el = document.createElement('div');
      el.className = 'sc-card';
      el.dataset.pos = String(idx);
      el.id = `sc-top-${idx}`;
      el.innerHTML = `
        <img src="${p.img}" alt="${safe(p.name)}">
        <div class="sc-card-price">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${safe(p.name)}</span>
          <strong>~${Math.round(p.price)} PLN</strong>
        </div>`;
      cardsLayer.appendChild(el);
    });

    for (let i = 0; i < top4.length; i++) {
      duckImg.src = `assets/duck/${poses[i % 4]}.png`;
      $(`sc-top-${i}`).classList.add('popped');
      if (!(await scSleep(680, myRun))) return;
      duckImg.src = 'assets/duck/idle_closed.png';
      if (!(await scSleep(200, myRun))) return;
    }
    if (!(await scSleep(1100, myRun))) return;

    // AKT 4: Skrzek + zbieranie do skrzydełka i wrzut do worka
    const sack = $('sc-sack'), sackCnt = $('sc-sack-count');
    let countInSack = 0;
    sack.classList.add('visible');
    duck.style.left = '46%';
    speech.textContent = 'ZRÓBMY TERAZ PODSUMOWANIE!';
    speech.classList.add('squawk');

    let sq = 0;
    const sqt = setInterval(() => { duckImg.src = `assets/duck/${sq++ % 2 === 0 ? 'gather' : 'talk_open'}.png`; }, 145);
    scTimers.push(sqt);
    if (!(await scSleep(500, myRun))) return;

    for (let i = 0; i < top4.length; i++) {
      const c = $(`sc-top-${i}`);
      c.classList.add('to-hand');
      if (!(await scSleep(240, myRun))) return;
      c.classList.add('in-sack');
      countInSack++;
      sackCnt.textContent = countInSack;
      sack.classList.add('bump');
      setTimeout(() => sack.classList.remove('bump'), 160);
      if (!(await scSleep(200, myRun))) return;
    }
    clearScTimers();
    duckImg.src = 'assets/duck/idle_closed.png';

    // AKT 5: Pozostałe części ze zdjęcia (jeśli wykryto >4)
    if (extras.length) {
      if (!(await scSleep(350, myRun))) return;
      speech.classList.remove('squawk');
      speech.textContent = 'Wrzućmy pozostałe z Twojego zdjęcia';
      const exLayer = $('sc-extras-layer');
      exLayer.innerHTML = '';

      for (let j = 0; j < extras.length; j++) {
        const p = extras[j];
        const ex = document.createElement('div');
        ex.className = 'sc-extra';
        ex.innerHTML = `<img src="${p.img}" alt="${safe(p.name)}"><div>${safe(p.name.slice(0, 14))} · ${Math.round(p.price)} PLN</div>`;
        exLayer.appendChild(ex);
        void ex.offsetWidth;
        duckImg.src = 'assets/duck/talk_open.png';
        ex.classList.add('emerge');
        if (!(await scSleep(280, myRun))) return;
        duckImg.src = 'assets/duck/gather.png';
        ex.classList.add('to-hand');
        if (!(await scSleep(300, myRun))) return;
        ex.classList.add('in-sack');
        countInSack++;
        sackCnt.textContent = countInSack;
        sack.classList.add('bump');
        setTimeout(() => sack.classList.remove('bump'), 160);
        duckImg.src = 'assets/duck/idle_closed.png';
        if (!(await scSleep(220, myRun))) return;
      }
    }

    // AKT 6: Zoom worka na cały ekran -> wnętrze worka staje się tłem!
    $('sc-main-photo').classList.add('fade-out');
    speech.classList.remove('visible', 'squawk');
    if (!(await scSleep(300, myRun))) return;
    duck.style.opacity = '0';
    sack.classList.add('zoom-full');
    if (!(await scSleep(580, myRun))) return;

    // AKT 7: Podsumowanie + wielki przycisk UTWÓRZ OGŁOSZENIE
    $('sc-sum-source').textContent = `■ WNĘTRZE WORKA // ${sourceLabel}`;
    $('sc-sum-desc').textContent = summaryNote || 'Rozpoznane komponenty gotowe do wystawienia jako jedno ogłoszenie.';
    $('sc-sum-count').textContent = `${sorted.length} SZT.`;
    $('sc-sum-total').textContent = String(totalVal);
    // Przycisk „Zapytaj kaczkę” tylko dla prawdziwych dopasowań VLM do katalogu (askable)
    const askBtn = (label, name, compId, devId) => `<button type="button" class="btn secondary sc-ask-duck" data-action="ask-duck-about" data-name="${safe(name)}" data-component-id="${safe(compId ?? '')}" data-device-id="${safe(devId ?? '')}">${label}</button>`;
    $('sc-sum-list').innerHTML = (matchedDevice ? `
      <div class="sc-item-row">
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Urządzenie: ${safe(matchedDevice.name)}</span>
        ${askBtn('Zapytaj kaczkę o to urządzenie', matchedDevice.name, '', matchedDevice.id)}
      </div>` : '') + sorted.map(p => `
      <div class="sc-item-row">
        <img src="${p.img}" alt="">
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${safe(p.name)}${p.ocr ? ` (${safe(p.ocr)})` : ''}</span>
        <strong style="color:var(--accent)">${Math.round(p.price)} PLN</strong>
        ${p.askable && p.component_id ? askBtn('Zapytaj kaczkę o tę część', p.name, p.component_id, matchedDevice?.id) : ''}
      </div>`).join('');
    $('sc-interior').classList.add('active');
  }

  async function processRealUploadedFile(file) {
    lastScanFile = file;
    const objUrl = URL.createObjectURL(file);
    $('sc-dropzone').classList.add('hidden');
    const mainImg = $('sc-main-img');
    mainImg.src = objUrl;
    await new Promise(res => { mainImg.onload = res; mainImg.onerror = res; });

    $('sc-main-photo').classList.add('visible');
    $('sc-scan-beam').classList.add('scanning');
    $('sc-photo-name').textContent = file.name.toUpperCase();
    $('sc-photo-count').textContent = '▲ ANALIZA VLM / OCR...';

    let vlm = null;
    try {
      vlm = await API.identifyPhoto(file, scScanType);
    } catch (err) {
      toast(`VLM API: ${err.message} — przełączam na wycenę z katalogu.`);
    }

    if (vlm && vlm.detections && vlm.detections.length > 0) {
      const items = [];
      for (const det of vlm.detections) {
        let price = null;
        if (det.matched_component_id) {
          const pInfo = await API.getPrice('component', det.matched_component_id);
          price = pInfo?.medians?.all?.median_price ?? pInfo?.medians?.month?.median_price ?? null;
        }
        if (price == null) price = API.estimateCategoryPrice(det.category, det.name);
        const cropped = det.bbox ? await API.cropBboxFromImage(mainImg, det.bbox) : objUrl;
        items.push({
          name: det.part_number ? `${det.name} (${det.part_number})` : det.name,
          ocr: det.ocr_marking || det.part_number || '',
          category: det.category,
          price: Number(price),
          component_id: det.matched_component_id || null,
          askable: Boolean(det.matched_component_id),
          img: cropped,
        });
      }
      const dev = vlm.device || {};
      const matchedDevice = dev.matched_device_id
        ? { id: dev.matched_device_id, name: [dev.manufacturer, dev.model].filter(Boolean).join(' ') || `Urządzenie #${dev.matched_device_id}` }
        : null;
      await runDuckValuationSequence(objUrl, file.name, items, vlm.summary, `PRAWDA VLM (${vlm.model}) + BAZA CEN`, matchedDevice);
    } else {
      // Fallback gdy serwer VLM nie jest uruchomiony: tniemy prawdziwe zdjęcie użytkownika na strefy + realne pozycje z bazy
      const fallbackBoxes = [
        { x: 0.05, y: 0.08, w: 0.42, h: 0.42, comp: components[2] || components[0] },
        { x: 0.52, y: 0.08, w: 0.42, h: 0.42, comp: components[8] || components[1] },
        { x: 0.05, y: 0.52, w: 0.42, h: 0.42, comp: components[9] || components[2] },
        { x: 0.52, y: 0.52, w: 0.42, h: 0.42, comp: components[1] || components[3] },
        { x: 0.28, y: 0.28, w: 0.40, h: 0.40, comp: components[4] || components[0] },
      ];
      const items = [];
      for (const fb of fallbackBoxes) {
        const c = fb.comp;
        const cropped = await API.cropBboxFromImage(mainImg, fb);
        items.push({
          name: c ? `${c.name} (${c.part_number})` : 'Komponent PCB',
          ocr: c?.part_number || '',
          price: c?.median_price ?? API.estimateCategoryPrice(c?.category, c?.name),
          component_id: c?.id || null,
          img: cropped,
        });
      }
      await sleep(750);
      await runDuckValuationSequence(objUrl, file.name, items, 'Rozpoznano komponenty na przesłanym zdjęciu (uruchom backend z IDENTIFICATION_ENABLED=true dla pełnego VLM).', 'LOKALNY PODGLĄD + SEED CEN');
    }
  }

  async function runDemoPhotoSequence() {
    $('sc-dropzone').classList.add('hidden');
    $('sc-main-img').src = 'assets/uploaded_parts_photo.jpg';
    $('sc-main-photo').classList.add('visible');
    $('sc-scan-beam').classList.add('scanning');
    $('sc-photo-name').textContent = 'MOJE_CZESCI_PC.JPG';
    $('sc-photo-count').textContent = '▲ SKANOWANIE 7 ELEMENTÓW...';
    await sleep(900);

    const demoParts = [
      { name: 'Karta GPU Dual-Fan', price: 280, img: 'assets/parts/gpu.jpg', ocr: 'GTX-1060' },
      { name: 'Procesor CPU Intel', price: 190, img: 'assets/parts/cpu.jpg', ocr: 'LGA1200' },
      { name: 'Dysk SSD M.2 NVMe',  price: 130, img: 'assets/parts/ssd.jpg', ocr: 'NVME-512G' },
      { name: 'RAM DDR4 2x8 GB',    price: 110, img: 'assets/parts/ram.jpg', ocr: 'DDR4-3200' },
      { name: 'Karta Wi-Fi PCIe',   price: 35,  img: 'assets/parts/wifi.jpg', ocr: 'WIFI-PCIE' },
      { name: 'Wentylator 120 mm',  price: 25,  img: 'assets/parts/fan.jpg', ocr: 'PWM-120' },
      { name: 'Kabel SATA',         price: 15,  img: 'assets/parts/sata.jpg', ocr: 'SATA-III' },
    ];
    await runDuckValuationSequence('assets/uploaded_parts_photo.jpg', 'moje_czesci_pc.jpg', demoParts, 'Wszystkie 7 podzespołów z wgranego zdjęcia zostało wycenionych i spakowanych do worka.', 'DEMO 7 KOMPONENTÓW');
  }

  // Zdarzenia skanera
  $('sc-btn-close').addEventListener('click', closeDuckScanner);
  $('sc-btn-reset').addEventListener('click', resetDuckScanner);
  $('sc-type-pcb').addEventListener('click', () => { scScanType = 'pcb'; $('sc-type-pcb').classList.add('active'); $('sc-type-device').classList.remove('active'); });
  $('sc-type-device').addEventListener('click', () => { scScanType = 'device'; $('sc-type-device').classList.add('active'); $('sc-type-pcb').classList.remove('active'); });
  $('sc-pick-file').addEventListener('click', () => $('sc-file-input').click());
  $('sc-file-input').addEventListener('change', e => {
    const f = e.target.files?.[0];
    if (f) { e.target.value = ''; processRealUploadedFile(f); }
  });
  $('sc-run-demo').addEventListener('click', runDemoPhotoSequence);

  $('sc-create-listing-btn').addEventListener('click', async () => {
    if (!lastScanSummary) return;
    const names = lastScanSummary.items.map(i => `${i.name} (~${Math.round(i.price)} zł)`).join(', ');
    const title = `Pakiet ${lastScanSummary.items.length} komponentów (${lastScanSummary.items[0]?.name || 'odzysk'})`;
    const price = lastScanSummary.totalVal;
    const description = `Automatyczna wycena AI Kaczki.\nWykryte komponenty: ${names}.\n${lastScanSummary.summaryNote || ''}`;

    if (API.live) {
      try {
        const created = await API.createListing({
          type: 'sell',
          title: title.slice(0, 250),
          description,
          component_id: lastScanSummary.items[0]?.component_id || null,
          price,
          latitude: 50.2945,
          longitude: 18.6714,
        }, user);
        if (lastScanFile && created?.id) {
          await API.uploadImage(lastScanFile, 'listing', created.id, user).catch(() => {});
        }
        toast(`■ Utworzono prawdziwe ogłoszenie #${created.id} w MariaDB!`);
        closeDuckScanner(true);
        await syncFromBackend(false);
        navigate('market', { id: null });
        return;
      } catch (err) {
        toast(`Nie udało się wysłać do API (${err.message}) — otwieram formularz.`);
      }
    }
    // Tryb lokalny lub pre-fill formularza
    editTarget = { type: 'sell', title, price, description };
    closeDuckScanner(true);
    navigate('form', { formKind: 'listing' });
  });

  // =========================================================================
  // GLOBALNE ZDARZENIA UI + SKRÓTY KLAWISZOWE NAWIGACJI
  // =========================================================================
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.querySelectorAll('[data-desk-nav]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.deskNav;
    if (['home', 'settings', 'notifications'].includes(t)) navigate(t);
    else switchTab(t);
  }));
  $('desk-brand-home')?.addEventListener('click', home);
  $('desk-nav-back')?.addEventListener('click', back);
  $('desk-nav-fwd')?.addEventListener('click', forward);
  $('back').addEventListener('click', back);
  $('home').addEventListener('click', home);
  $('settings-button').addEventListener('click', () => navigate('settings'));
  $('notifications-button').addEventListener('click', () => navigate('notifications'));

  document.addEventListener('keydown', e => {
    const overlayOpen = $('duck-scanner-overlay')?.classList.contains('open');
    if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      back();
      return;
    }
    if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      forward();
      return;
    }
    if (e.key === 'Escape') {
      if (overlayOpen) {
        e.preventDefault();
        closeDuckScanner();
        return;
      }
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (!inInput && ['component', 'device', 'listing', 'guide', 'thread', 'person', 'form', 'conversation'].includes(view)) {
        e.preventDefault();
        back();
      }
    }
  });

  document.addEventListener('click', async e => {
    const crumb = e.target.closest('[data-crumb-idx]');
    if (crumb) {
      const idx = Number(crumb.dataset.crumbIdx);
      const item = currentBreadcrumbs[idx];
      if (item?.target) {
        navigate(item.target.view, { id: item.target.id ?? null, sub: item.target.sub || null });
      }
      return;
    }

    const mapOpen = e.target.closest('[data-map-open]');
    if (mapOpen) { go('listing', { id: mapOpen.dataset.mapOpen }); return; }

    const dq = e.target.closest('[data-duck-q]');
    if (dq) { handleDuckChatSubmit(dq.dataset.duckQ); return; }

    const open = e.target.closest('[data-open]');
    if (open) { go(open.dataset.open, { id: open.dataset.id }); return; }

    const mtype = e.target.closest('[data-market-type]');
    if (mtype) { marketType = mtype.dataset.marketType; render({ preserveScroll: true, skipAnim: true }); return; }

    const pal = e.target.closest('[data-palette]');
    if (pal) {
      theme = pal.dataset.palette;
      localStorage.setItem('elektro_theme', theme);
      render({ preserveScroll: true, skipAnim: true });
      return;
    }

    const a = e.target.closest('[data-action]');
    if (!a) return;
    const act = a.dataset.action, id = a.dataset.id, kind = a.dataset.kind;

    if (act === 'nav-back') { back(); return; }
    if (act === 'open-duck-scanner') { openDuckScanner(); return; }
    if (act === 'ask-duck-about') {
      // Ze skanera: zamknij nakładkę, otwórz czat i wyślij pytanie z kontekstem ID z VLM
      const compId = a.dataset.componentId || null, devId = a.dataset.deviceId || null;
      const name = a.dataset.name || '';
      const question = compId
        ? `${name}: co to za element i do czego mogę go wykorzystać?`
        : `${name}: co to za urządzenie i jakie wartościowe komponenty mogę z niego odzyskać?`;
      if (duckChatBusy) { toast('Kaczka jeszcze odpowiada na poprzednie pytanie. Spróbuj za chwilę.'); return; }
      closeDuckScanner();
      await go('conversation', { id: 'AI Kaczka' });
      handleDuckChatSubmit(question, { componentId: compId, deviceId: devId });
      return;
    }
    if (act === 'reset-duck-chat') {
      duckChatHistory = [];
      duckChatTurns = [{ role: 'assistant', text: 'Witaj, naczelny złomiarzu. Czego dzisiaj szukasz?' }];
      renderDuckChatTurns();
      return;
    }
    if (act === 'type-component' || act === 'type-device' || act === 'type-guide') {
      navigate('catalog', { sub: { catalogType: act.split('-')[1], category: 'Wszystkie' } });
      return;
    }
    if (act === 'stock-items' || act === 'stock-make') {
      navigate('stock', { sub: { stockMode: act === 'stock-make' ? 'make' : 'items' } });
      return;
    }
    if (act === 'community-forum' || act === 'community-chat') {
      navigate('community', { sub: { communityMode: act.split('-')[1] } });
      return;
    }
    if (act === 'market-list' || act === 'market-map') {
      navigate('market', { sub: { marketMode: act.split('-')[1] } });
      return;
    }
    if (act === 'add-listing' || act === 'add-component' || act === 'add-thread') {
      editTarget = null;
      navigate('form', { formKind: act.slice(4) });
      return;
    }
    if (act === 'listing-from') {
      const obj = kind === 'device' ? findDevice(id) : findComponent(id);
      editTarget = { type: 'sell', title: obj ? (obj.name || `${obj.manufacturer} ${obj.model}`) : '', price: obj?.median_price || '' };
      navigate('form', { formKind: 'listing' });
      return;
    }
    if (act === 'start') { navigate('settings'); return; }
    if (act === 'choose-user') {
      user = id;
      localStorage.setItem('elektro_user', user);
      toast(`Aktywny użytkownik (X-User): ${user}`);
      await syncFromBackend(false);
      return;
    }
    if (act === 'stock-add') {
      const payload = kind === 'device' ? { device_id: Number(id), quantity: 1, is_public: true } : { component_id: Number(id), quantity: 1, is_public: true };
      if (API.live) {
        try { await API.addInventory(payload, user); toast('■ Dodano do zapasu w MariaDB!'); await syncFromBackend(false); return; }
        catch (err) { toast(`Błąd API: ${err.message}`); return; }
      }
      const c = kind === 'component' ? findComponent(id) : null;
      const d = kind === 'device' ? findDevice(id) : null;
      inventory.unshift({ id: Date.now(), component: c ? { id: c.id, part_number: c.part_number, name: c.name } : null, device: d ? { id: d.id, manufacturer: d.manufacturer, model: d.model } : null, quantity: 1, is_public: true, faults: [] });
      toast('■ Dodano do lokalnego zapasu.');
      syncDesktopHud();
      return;
    }
    if (act === 'vote') {
      if (API.live) {
        try { await API.vote(kind, id, user); toast('■ Dodano głos zaufania w MariaDB!'); await syncFromBackend(false); return; }
        catch (err) { toast(`Głosowanie: ${err.message}`); return; }
      }
      toast('■ Głos potwierdzenia zapisany lokalnie.');
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'catalog-search') {
      const pos = e.target.selectionStart;
      search = e.target.value;
      if (API.live) {
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(async () => {
          const res = await API.searchCatalog(catalogType, search.trim()).catch(() => null);
          if (res?.items) {
            if (catalogType === 'device') devices = res.items;
            else components = res.items;
            render({ preserveScroll: true, skipAnim: true });
            const inp2 = $('catalog-search');
            if (inp2) { inp2.focus(); inp2.setSelectionRange(pos, pos); }
          }
        }, 220);
      } else {
        render({ preserveScroll: true, skipAnim: true });
        const inp = $('catalog-search');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      }
    }
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'category-filter') { category = e.target.value; render({ preserveScroll: true, skipAnim: true }); }
    if (e.target.id === 'verified-filter') { verifiedOnly = e.target.checked; render({ preserveScroll: true, skipAnim: true }); }
  });

  document.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === 'duck-chat-form') {
      handleDuckChatSubmit($('duck-chat-input').value);
      return;
    }
    if (f.id === 'home-search-form') {
      search = $('home-search-input').value.trim();
      catalogType = 'component';
      category = 'Wszystkie';
      switchTab('catalog');
      return;
    }
    if (f.id === 'server-form') {
      API.setBaseUrl($('server-address').value);
      await syncFromBackend(true);
      return;
    }
    if (f.id === 'reply-form') {
      const content = $('reply-text').value.trim();
      if (!content) return;
      if (API.live) {
        try {
          await API.req(`/api/forum/threads/${windowState.id}/posts`, { method: 'POST', json: { content } }, user);
          toast('■ Dodano odpowiedź w MariaDB!');
          await syncFromBackend(false);
          return;
        } catch (err) { toast(`Błąd: ${err.message}`); return; }
      }
      const t = threads.find(x => String(x.id) === String(windowState.id));
      if (t) { t.posts = t.posts || []; t.posts.push({ author: user, author_level: 5, content }); }
      render();
      return;
    }
    if (f.id === 'entity-form') {
      const fd = new FormData(f), k = f.dataset.kind;
      if (k === 'listing') {
        const type = fd.get('type'), title = String(fd.get('title') || '').trim(), description = String(fd.get('body') || '').trim();
        const rawPrice = fd.get('price');
        const price = type === 'sell' && rawPrice !== '' ? Number(rawPrice) : null;
        if (API.live) {
          try {
            await API.createListing({ type, title, description, price, latitude: 50.2945, longitude: 18.6714 }, user);
            toast('■ Ogłoszenie zapisane w MariaDB!');
            await syncFromBackend(false);
            switchTab('market');
            return;
          } catch (err) { toast(`Błąd API: ${err.message}`); return; }
        }
        listings.unshift({ id: 'loc_' + Date.now(), type, title, description, price, latitude: 50.2945, longitude: 18.6714, place: 'Gliwice', is_active: true, trust_points: 10, trust_rank: 'Potwierdzone', seller: { username: user, level: 5 }, img: API.photos.board, faults: [] });
        toast('■ Ogłoszenie zapisane lokalnie.');
        switchTab('market');
        return;
      }
      if (k === 'component') {
        const payload = { part_number: String(fd.get('part_number') || '').trim(), name: String(fd.get('title') || '').trim(), manufacturer: String(fd.get('manufacturer') || '').trim() || null, category: String(fd.get('category') || '').trim() || null, description: String(fd.get('body') || '').trim() || null };
        if (API.live) {
          try { await API.req('/api/components', { method: 'POST', json: payload }, user); toast('■ Komponent dodany do MariaDB!'); await syncFromBackend(false); switchTab('catalog'); return; }
          catch (err) { toast(`Błąd API: ${err.message}`); return; }
        }
        components.unshift({ id: Date.now(), ...payload, trust_points: 5, trust_rank: 'Nowe', img: API.photos.chip });
        toast('■ Komponent dodany lokalnie.');
        switchTab('catalog');
        return;
      }
      if (k === 'thread') {
        const payload = { title: String(fd.get('title') || '').trim(), content: String(fd.get('body') || '').trim() };
        if (API.live) {
          try { await API.req('/api/forum/threads', { method: 'POST', json: payload }, user); toast('■ Wątek utworzony w MariaDB!'); await syncFromBackend(false); switchTab('community'); return; }
          catch (err) { toast(`Błąd API: ${err.message}`); return; }
        }
        threads.unshift({ id: Date.now(), title: payload.title, author: user, reply_count: 0, posts: [{ author: user, author_level: 5, content: payload.content }] });
        toast('■ Wątek dodany lokalnie.');
        switchTab('community');
      }
    }
  });

  // Start natychmiastowy z przywróceniem trasy z URL (#/...) + cicha synchronizacja z backendem w tle
  setAppMode(appMode);
  const initialRoute = parseHashRoute(location.hash);
  navigate(initialRoute.view, {
    id: initialRoute.id,
    formKind: initialRoute.formKind,
    sub: initialRoute.sub,
    replace: true,
  });
  syncFromBackend(false);

  window.addEventListener('load', () => {
    if (window.lucide) lucide.createIcons();
  });
})();
