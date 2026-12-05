/* Bimity – szkic GUI na PC. Bez frameworka: routing po #, widoki składane z HTML. */
(function () {
  'use strict';

  const D = window.BIMITY;
  const $ = (sel, root = document) => root.querySelector(sel);

  // Ikony Nerd Fonts (Material Design, kody z glyphnames.json).
  const I = {
    market: 'f07c7', inventory: 'f03d7', crafting: 'f1323', catalog: 'f05da', forum: 'f028c',
    duck: 'f01e5', search: 'f0349', where: 'f034e', list: 'f0572', grid: 'f0570', server: 'f048d',
    left: 'f0141', right: 'f0142', bell: 'f009a', cog: 'f0493', chip: 'f061a', device: 'f0322',
    user: 'f0004', eye: 'f0208', plus: 'f0415', send: 'f048a', close: 'f0156', tag: 'f04f9',
    star: 'f04ce', check: 'f012c', arrow: 'f0054', recycle: 'f044c', message: 'f0369', home: 'f02dc',
  };
  const icon = (name, cls = '') => `<i class="i ${cls}" aria-hidden="true">&#x${I[name]};</i>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = (id) => `img/foto-${id}.jpg`;

  const TYPE_LABEL = { sell: 'sprzedam', give: 'oddam', seek: 'szukam', trade: 'wymienię' };

  const state = { views: { market: 'list', katalog: 'tiles' }, where: 'Kraków', q: '', catalog: 'devices', category: 'wszystkie', slide: 0 };

  // ---------- pomocnicze ----------

  function km(a, b) {
    const r = (x) => (x * Math.PI) / 180;
    const dLat = r(b[0] - a[0]);
    const dLon = r(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  }
  function distLabel(at) {
    const d = km(D.cities[state.where], at);
    return d < 1 ? '< 1 km' : `${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} km`;
  }
  function priceHtml(l) {
    if (l.type === 'sell') return `<span class="price">${l.price} zł</span>`;
    if (l.type === 'give') return '<span class="price free">za darmo</span>';
    if (l.type === 'trade') return '<span class="price other">wymiana</span>';
    return '<span class="price other">szuka</span>';
  }
  const imgOrEmpty = (id, cls, glyph = 'chip') =>
    id ? `<img class="${cls}" src="${photo(id)}" alt="">` : `<div class="${cls} empty-photo">${icon(glyph)}</div>`;

  function searchBar(placeholder, withWhere = true) {
    const opts = Object.keys(D.cities)
      .map((c) => `<option ${c === state.where ? 'selected' : ''}>${c}</option>`)
      .join('');
    return `<label class="search">${icon('search')}<input id="q" value="${esc(state.q)}" placeholder="${placeholder}" autocomplete="off">
      ${withWhere ? `<span class="where">${icon('where')}<select id="where" aria-label="Gdzie">${opts}</select></span>` : ''}</label>`;
  }
  // Widok lista / kafelki pamiętany osobno dla każdego ekranu.
  const viewOf = () => state.views[route()] || 'list';
  function viewToggle() {
    const v = viewOf();
    return `<div class="seg" role="group" aria-label="Widok">
      <button data-view="list" class="${v === 'list' ? 'on' : ''}" title="Lista">${icon('list')}</button>
      <button data-view="tiles" class="${v === 'tiles' ? 'on' : ''}" title="Kafelki">${icon('grid')}</button></div>`;
  }
  const match = (...fields) => {
    const q = state.q.trim().toLowerCase();
    return !q || fields.some((f) => String(f ?? '').toLowerCase().includes(q));
  };

  // ---------- widoki ----------

  function home() {
    const slides = D.slides
      .map((s, i) => {
        if (s.network) {
          const top = D.leaderboard.slice(0, 3).map(([n, p], k) => `<span>${k + 1}. ${esc(n)} · ${p} pkt</span>`).join('');
          return `<div class="slide scan ${i === state.slide ? 'on' : ''}">
            <div class="netgrid"><span class="kicker">${s.kicker}</span><h2 style="margin:12px 0 0;font-size:40px">Stan sieci</h2>
            <div class="cells">
              <div class="cell"><b>${D.stats.users}</b><span class="label">warsztatowców</span></div>
              <div class="cell"><b>${D.stats.listings}</b><span class="label">aktywnych ogłoszeń</span></div>
              <div class="cell"><b>${D.stats.inventory}</b><span class="label">pozycji w zapasach</span></div>
              <div class="cell"><b>${D.stats.components}</b><span class="label">komponentów</span></div>
              <div class="cell"><b>${D.stats.devices}</b><span class="label">urządzeń</span></div>
              <div class="cell"><b>${D.stats.instructions}</b><span class="label">instrukcji</span></div>
            </div><div class="board"><span class="label">ranking</span>${top}</div></div></div>`;
        }
        const credit = D.photos[s.photo];
        return `<div class="slide scan ${i === state.slide ? 'on' : ''}">
          <img src="${photo(s.photo)}" alt="${esc(credit.device)}">
          <div class="copy"><span class="kicker">${s.kicker}</span><h2>${esc(s.title)}</h2>
            <div class="big"><b>${s.stat[0]}</b><span class="muted">${s.stat[1]}</span></div></div>
          <span class="credit">${esc(credit.device)} · fot. ${esc(credit.author)} · ${credit.license}</span></div>`;
      })
      .join('');
    const dots = D.slides.map((_, i) => `<button data-slide="${i}" class="${i === state.slide ? 'on' : ''}" aria-label="Slajd ${i + 1}"></button>`).join('');
    return `<div class="page">
      <section class="hero" aria-roledescription="karuzela">${slides}
        <button class="arrow prev" data-step="-1" aria-label="Poprzedni">${icon('left')}</button>
        <button class="arrow next" data-step="1" aria-label="Następny">${icon('right')}</button>
        <div class="dots">${dots}</div></section>
      <nav class="home-row">
        <a href="#/market">${icon('market')}<div><b>Market</b><span>${D.stats.listings} ogłoszeń w okolicy</span></div></a>
        <a href="#/inventory">${icon('inventory')}<div><b>Inventory</b><span>${D.inventory.length} pozycji w zapasie</span></div></a>
        <a href="#/crafting">${icon('crafting')}<div><b>Crafting</b><span>${craftable().length} do zrobienia od ręki</span></div></a>
        <a href="#/katalog">${icon('catalog')}<div><b>Katalog</b><span>${D.stats.devices} urządzeń · ${D.stats.components} części</span></div></a>
      </nav></div>`;
  }

  function market() {
    const items = D.listings
      .filter((l) => match(l.title, l.item, l.user))
      .sort((a, b) => km(D.cities[state.where], a.at) - km(D.cities[state.where], b.at));
    const body =
      viewOf() === 'list'
        ? `<div class="rows">${items
            .map(
              (l) => `<a class="row" href="#/market">
          ${imgOrEmpty(l.photo, 'ph')}
          <div class="body"><span><span class="tag ${l.type}">${TYPE_LABEL[l.type]}</span></span>
            <span class="title">${esc(l.title)}</span>
            <span class="user">${icon('user')} ${esc(l.user)}</span>
            <span class="muted" style="font-size:12px">${esc(l.item)}</span></div>
          <div class="side"><span class="dist">${icon('where')} ${distLabel(l.at)}</span>${priceHtml(l)}</div></a>`,
            )
            .join('')}</div>`
        : `<div class="tiles">${items
            .map(
              (l) => `<a class="tile" href="#/market">${imgOrEmpty(l.photo, 'ph')}
          <div class="body"><span><span class="tag ${l.type}">${TYPE_LABEL[l.type]}</span></span>
            <span class="title">${esc(l.title)}</span>
            <span class="muted" style="font-size:11px">${icon('user')} ${esc(l.user)}</span>
            <div class="foot"><span class="dist">${icon('where')} ${distLabel(l.at)}</span>${priceHtml(l)}</div></div></a>`,
            )
            .join('')}</div>`;
    return `<div class="page">
      <div class="page-head"><h1>Market</h1>${searchBar('szukaj: nazwa, część, użytkownik')}<span class="grow"></span>${viewToggle()}
        <button class="btn">${icon('plus')} Wystaw</button></div>
      <div class="chips"><span class="label" style="align-self:center;margin-right:6px">od ${state.where} · ${items.length} ogłoszeń</span></div>
      ${body}</div>`;
  }

  function inventory() {
    const items = D.inventory.filter((it) => match(it.name, it.sub, it.category));
    const pieces = D.inventory.reduce((s, it) => s + it.qty, 0);
    const rows = items
      .map(
        (it) => `<tr>
        <td style="width:70px">${imgOrEmpty(it.photo, 'thumb', it.kind === 'device' ? 'device' : 'chip')}</td>
        <td class="nm"><b>${esc(it.name)}</b><span>${esc(it.sub || it.category)}</span></td>
        <td><span class="tag">${it.kind === 'device' ? 'urządzenie' : 'komponent'}</span></td>
        <td class="qty">${it.qty}<span class="muted" style="font-size:11px;font-weight:400"> szt.</span></td>
        <td><span class="vis">${icon('eye')} publiczne</span></td>
        <td><div class="acts"><button class="mini">${icon('tag')} wystaw</button><button class="mini">${icon('crafting')} craft</button></div></td></tr>`,
      )
      .join('');
    return `<div class="page">
      <div class="page-head"><h1>Inventory</h1>${searchBar('szukaj w zapasie', false)}<span class="grow"></span>
        <button class="btn">${icon('plus')} Dodaj</button></div>
      <div class="stats">
        <div><b>${D.inventory.length}</b><span class="label">pozycji</span></div>
        <div><b>${pieces}</b><span class="label">sztuk</span></div>
        <div><b>${D.inventory.filter((i) => i.kind === 'device').length}</b><span class="label">urządzeń do rozbiórki</span></div>
        <div><b>${craftable().length}</b><span class="label">instrukcji od ręki</span></div>
      </div>
      <table class="inv"><thead><tr><th></th><th>Przedmiot</th><th>Typ</th><th>Ilość</th><th>Widoczność</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  const owned = () => new Set(D.inventory.filter((i) => i.kind === 'component').map((i) => i.name));
  function progress(instr) {
    const have = owned();
    const got = instr.parts.filter((p) => have.has(p)).length;
    return { got, need: instr.parts.length };
  }
  const craftable = () => D.instructions.filter((i) => { const p = progress(i); return p.got === p.need; });

  function partsHtml(instr) {
    const have = owned();
    return `<div class="parts">${instr.parts
      .map((p) => `<span class="part ${have.has(p) ? 'have' : 'miss'}">${have.has(p) ? icon('check') : icon('chip')} ${esc(p)}</span>`)
      .join('')}</div>`;
  }
  function craftCard(instr) {
    const p = progress(instr);
    const pct = Math.round((p.got / p.need) * 100);
    return `<article class="craft"><span class="t">${esc(instr.title)}</span>
      <span class="muted" style="font-size:11px">${icon('user')} ${esc(instr.author)}</span>
      ${partsHtml(instr)}
      <div class="meter ${p.got === p.need ? 'full' : ''}"><i style="width:${pct}%"></i></div>
      <div class="foot"><span>${p.got}/${p.need} części w zapasie</span><span>${p.got === p.need ? 'gotowe do zrobienia' : `brakuje ${p.need - p.got}`}</span></div></article>`;
  }

  function crafting() {
    const month = D.instructions.find((i) => i.id === D.craftOfMonth);
    const list = D.instructions.filter((i) => i.id !== month.id && match(i.title, i.parts.join(' '), i.author));
    const scored = list
      .map((i) => ({ i, p: progress(i) }))
      .filter((x) => x.p.got > 0)
      .sort((a, b) => b.p.got / b.p.need - a.p.got / a.p.need);
    const rest = list.filter((i) => progress(i).got === 0);
    return `<div class="page">
      <div class="page-head"><h1>Crafting</h1>${searchBar('szukaj projektu albo części', false)}</div>
      <section class="feature">
        <div class="art"><span class="tag sell badge-month">${icon('star')} craft miesiąca</span><span class="glyphs">${icon('chip')}</span></div>
        <div class="info"><span class="kicker">Craft of the month</span><h2>${esc(month.title)}</h2>
          <span class="muted">${icon('user')} ${esc(month.author)}</span>
          <span class="label">Potrzebne części</span>${partsHtml(month)}
          <div style="margin-top:auto;display:flex;gap:8px"><button class="btn">Otwórz instrukcję</button><button class="btn ghost">Czego brakuje</button></div></div>
      </section>
      <div class="section-title"><h3>Z Twojego inventory</h3><span class="line"></span><span class="label">dopasowane do zapasu</span></div>
      <div class="crafts">${scored.map((x) => craftCard(x.i)).join('') || '<p class="muted">Brak dopasowań.</p>'}</div>
      <div class="section-title"><h3>Pozostałe projekty</h3><span class="line"></span></div>
      <div class="crafts">${rest.map(craftCard).join('')}</div></div>`;
  }

  function katalog() {
    const isDev = state.catalog === 'devices';
    const src = isDev ? D.devices : D.components;
    const cats = ['wszystkie', ...new Set(src.map((x) => x.category))];
    if (!cats.includes(state.category)) state.category = 'wszystkie';
    const items = src.filter(
      (x) => (state.category === 'wszystkie' || x.category === state.category) && match(x.name, x.pn, x.maker, x.category),
    );
    const chips = cats.map((c) => `<button class="chip ${c === state.category ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    const body = isDev
      ? viewOf() === 'tiles'
        ? `<div class="tiles">${items
            .map((d) => `<a class="tile" href="#/katalog">${imgOrEmpty(d.photo, 'ph', 'device')}<div class="body"><span class="title">${esc(d.name)}</span><span class="muted" style="font-size:11px">${esc(d.category)}</span></div></a>`)
            .join('')}</div>`
        : `<div class="rows cat-rows">${items
            .map((d) => `<a class="row" href="#/katalog">${imgOrEmpty(d.photo, 'ph', 'device')}<div class="body"><span class="title">${esc(d.name)}</span><span class="muted">${esc(d.category)}</span></div><div class="side"><span class="label">urządzenie</span></div></a>`)
            .join('')}</div>`
      : viewOf() === 'tiles'
        ? `<div class="tiles">${items
            .map((c) => `<a class="tile" href="#/katalog"><div class="ph empty-photo">${icon('chip')}</div><div class="body"><span class="pn">${esc(c.pn)}</span><span class="title" style="font-weight:400">${esc(c.name)}</span><span class="muted" style="font-size:11px">${esc(c.maker)} · ${esc(c.category)}</span></div></a>`)
            .join('')}</div>`
        : `<div class="rows cat-rows">${items
            .map((c) => `<a class="row" href="#/katalog"><div class="ph empty-photo">${icon('chip')}</div><div class="body"><span class="pn">${esc(c.pn)}</span><span>${esc(c.name)}</span></div><div class="side"><span class="muted" style="font-size:12px">${esc(c.maker)}</span><span class="tag">${esc(c.category)}</span></div></a>`)
            .join('')}</div>`;
    return `<div class="page">
      <div class="page-head"><h1>Katalog</h1>${searchBar(isDev ? 'szukaj urządzenia: producent, model' : 'szukaj części: oznaczenie, nazwa', false)}<span class="grow"></span>
        <div class="seg" role="group" aria-label="Rodzaj">
          <button data-kind="devices" class="${isDev ? 'on' : ''}">${icon('device')} Urządzenia</button>
          <button data-kind="components" class="${!isDev ? 'on' : ''}">${icon('chip')} Komponenty</button></div>
        ${viewToggle()}</div>
      <div class="chips">${chips}</div>${body}</div>`;
  }

  function forum() {
    const rows = D.threads
      .filter((t) => match(t.title, t.user))
      .map((t) => `<a class="row" href="#/forum"><div class="ic">${icon('message')}</div>
        <div class="body"><span class="title">${esc(t.title)}</span><span class="user">${icon('user')} ${esc(t.user)} · ${t.when}</span></div>
        <div class="side"><span class="label">odpowiedzi</span><span class="price other">${t.replies}</span></div></a>`)
      .join('');
    return `<div class="page"><div class="page-head"><h1>Forum</h1>${searchBar('szukaj wątku', false)}<span class="grow"></span>
      <button class="btn">${icon('plus')} Nowy wątek</button></div><div class="rows threads">${rows}</div></div>`;
  }

  const VIEWS = { '': home, market, inventory, crafting, katalog, forum };

  // ---------- render ----------

  function route() {
    return (location.hash.replace(/^#\/?/, '').split('/')[0] || '').toLowerCase();
  }

  let timer = null;
  function render(keepFocus) {
    const r = route();
    const view = VIEWS[r] || home;
    const focused = keepFocus && document.activeElement && document.activeElement.id === 'q';
    const pos = focused ? document.activeElement.selectionStart : 0;
    $('#main').innerHTML = view();
    document.querySelectorAll('.menu a').forEach((a) => a.classList.toggle('active', a.dataset.route === r));
    if (focused) {
      const q = $('#q');
      q.focus();
      q.setSelectionRange(pos, pos);
    }
    clearInterval(timer);
    if (view === home) timer = setInterval(() => step(1), 7000);
  }
  function step(d) {
    state.slide = (state.slide + d + D.slides.length) % D.slides.length;
    document.querySelectorAll('.slide').forEach((s, i) => s.classList.toggle('on', i === state.slide));
    document.querySelectorAll('.dots button').forEach((b, i) => b.classList.toggle('on', i === state.slide));
  }

  // ---------- zdarzenia ----------

  document.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.dataset.step) { step(Number(t.dataset.step)); clearInterval(timer); return; }
    if (t.dataset.slide) { state.slide = Number(t.dataset.slide) - 1; step(1); clearInterval(timer); return; }
    if (t.dataset.view) { state.views[route()] = t.dataset.view; render(); return; }
    if (t.dataset.kind) { state.catalog = t.dataset.kind; state.category = 'wszystkie'; render(); return; }
    if (t.dataset.cat) { state.category = t.dataset.cat; render(); return; }
    if (t.id === 'duck-btn' || t.id === 'duck-close') { toggleDuck(); return; }
    if (t.id === 'status-btn') { $('#server-pop').classList.toggle('open'); return; }
    if (t.id === 'server-close') { $('#server-pop').classList.remove('open'); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') { state.q = e.target.value; render(true); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'where') { state.where = e.target.value; render(); }
  });
  window.addEventListener('hashchange', () => { state.q = ''; render(); $('#main').scrollTop = 0; });

  // ---------- AI Kaczka ----------

  const duckReplies = [
    'Kwa! Z Twojego zapasu (NE555 × 10) od ręki zrobisz „Migacz LED na NE555”.',
    'Do „Regulowanego zasilacza na LM317” brakuje Ci tylko diody 1N4007. Kwa!',
    'Routery TP-Link TL-WR841N mają w środku SoC Qualcomm Atheros. Rozbierz jeden, drugi wystaw.',
  ];
  let replyIdx = 0;
  function toggleDuck() {
    const open = $('#drawer').classList.toggle('open');
    $('#duck-btn').classList.toggle('on', open);
    if (open) $('#duck-input').focus();
  }
  $('#duck-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#duck-input');
    const text = input.value.trim();
    if (!text) return;
    const box = $('#duck-msgs');
    box.insertAdjacentHTML('beforeend', `<div class="msg me"><span class="who">${esc(D.me.nick)}</span>${esc(text)}</div>`);
    input.value = '';
    const img = $('#duck-face');
    img.src = 'img/talk_open.png';
    setTimeout(() => {
      box.insertAdjacentHTML('beforeend', `<div class="msg"><span class="who">AI Kaczka</span>${esc(duckReplies[replyIdx++ % duckReplies.length])}</div>`);
      box.scrollTop = box.scrollHeight;
      img.src = 'img/idle_closed.png';
    }, 700);
    box.scrollTop = box.scrollHeight;
  });

  // ---------- start ----------

  $('#me-avatar').textContent = D.me.name[0];
  $('#me-name').textContent = D.me.name;
  $('#me-nick').textContent = '@' + D.me.nick;
  $('#me-rank').textContent = `Poziom ${D.me.level} · ${D.me.points} pkt`;
  $('#status-host').textContent = D.server.host;
  $('#server-input').value = D.server.host;
  render();
})();
