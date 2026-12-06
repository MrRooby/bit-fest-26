/* Elektroświadomość – szkic GUI na PC. Bez frameworka: routing po #, widoki składane z HTML. */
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
    map: 'f034d', gps: 'f01a4', upload: 'f0552', camera: 'f0100', image: 'f087c', download: 'f01da', trash: 'f01b4',
    scan: 'f1276', pencil: 'f03eb', swap: 'f0019', refresh: 'f0450',
  };
  const icon = (name, cls = '') => `<i class="i ${cls}" aria-hidden="true">&#x${I[name]};</i>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = (id) => `img/foto-${id}.jpg`;

  const TYPE_LABEL = { sell: 'sprzedam', give: 'oddam', seek: 'szukam', trade: 'wymienię' };

  const DT = window.BIMITY_DETAILS;
  const CT = window.BIMITY_CONTENT;
  const listingHref = (id) => `#/ogloszenie/${id}`;
  const instrHref = (id) => `#/instrukcja/${id}`;
  const threadHref = (id) => `#/watek/${id}`;
  // Poziom jak w backendzie (core/points.py): co 100 pkt.
  const levelOf = (nick) => Math.floor((CT.users[nick] ?? 0) / 100) + 1;
  const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  function dateLabel(s) {
    const [y, m, d] = s.slice(0, 10).split('-');
    return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}${s.length > 10 ? `, ${s.slice(11)}` : ''}`;
  }
  function userCard(nick, note = '') {
    const href = nick === D.me.nick ? '#/profil' : `#/profil/${encodeURIComponent(nick)}`;
    return `<a class="user-card" href="${href}"><span class="ava">${esc(nick[0].toUpperCase())}</span>
      <span class="u"><b>${esc(nick)}</b><small>Poziom ${levelOf(nick)} · ${CT.users[nick] ?? 0} pkt${note ? ` · ${note}` : ''}</small></span></a>`;
  }
  const devHref = (id) => `#/urzadzenie/${id}`;
  const compHref = (pn) => `#/komponent/${encodeURIComponent(pn)}`;
  const itemHref = (x) => (x.device ? devHref(x.device) : x.pn && DT.components[x.pn] ? compHref(x.pn) : null);
  const devIdByPhoto = (photoId) => Object.values(DT.devices).find((d) => d.photo === photoId)?.id;
  // Rangi zaufania z backendu (core/trust.py).
  const trust = (p) => (p >= 100 ? ['Zweryfikowane', 'good'] : p >= 50 ? ['Zaufane', 'good'] : p >= 10 ? ['Potwierdzone', 'mid'] : ['Nowe', 'new']);
  function medianText(m) {
    const all = m && m.all;
    return all && all[0] != null ? `${all[0].toLocaleString('pl-PL')} zł` : '—';
  }
  function medianNote(m) {
    const all = m && m.all;
    return all && all[0] != null ? `mediana z ${all[1]} sprzedaży` : 'brak sprzedaży';
  }

  const state = { views: { market: 'list', katalog: 'tiles' }, radius: 100, period: '90', where: 'Kraków', q: '', catalog: 'devices', category: 'wszystkie', slide: 0, chatWith: null, type: 'all', pin: null, draft: null, modal: false, idraft: null, cdraft: null, offline: { catalog: null, photos: false, instr: new Set() }, scan: { mode: 'pcb', photo: null, history: [] } };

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
      <button data-view="tiles" class="${v === 'tiles' ? 'on' : ''}" title="Kafelki">${icon('grid')}</button>${route() === 'market' ? `
      <button data-view="map" class="${v === 'map' ? 'on' : ''}" title="Mapa">${icon('map')}</button>` : ''}</div>`;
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
          return `<div class="slide ${i === state.slide ? 'on' : ''}">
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
        return `<div class="slide ${i === state.slide ? 'on' : ''}">
          <img src="${photo(s.photo)}" alt="${esc(credit.device)}">
          <div class="copy"><span class="kicker">${s.kicker}</span><h2>${esc(s.title)}</h2>
            <div class="big"><b>${s.stat[0]}</b><span class="muted">${s.stat[1]}</span></div></div>
          <span class="credit">${esc(credit.device)} · fot. ${esc(credit.author)} · ${credit.license}</span></div>`;
      })
      .join('');
    const dots = D.slides.map((_, i) => `<button data-slide="${i}" class="${i === state.slide ? 'on' : ''}" aria-label="Slajd ${i + 1}"></button>`).join('');
    return `<div class="page full">
      <section class="hero" aria-roledescription="karuzela">${slides}
        <button class="arrow prev" data-step="-1" aria-label="Poprzedni">${icon('left')}</button>
        <button class="arrow next" data-step="1" aria-label="Następny">${icon('right')}</button>
        <div class="dots">${dots}</div></section>
      </div>`;
  }

  function market() {
    const items = D.listings
      .filter((l) => !l.closed && (state.type === 'all' || l.type === state.type) && match(l.title, l.item, l.user))
      .sort((a, b) => km(D.cities[state.where], a.at) - km(D.cities[state.where], b.at));
    const body = viewOf() === 'map' ? marketMap(items) :
      viewOf() === 'list'
        ? `<div class="rows">${items
            .map(
              (l) => `<a class="row" href="${listingHref(l.id)}">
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
              (l) => `<a class="tile" href="${listingHref(l.id)}">${imgOrEmpty(l.photo, 'ph')}
          <div class="body"><span><span class="tag ${l.type}">${TYPE_LABEL[l.type]}</span></span>
            <span class="title">${esc(l.title)}</span>
            <span class="muted" style="font-size:11px">${icon('user')} ${esc(l.user)}</span>
            <div class="foot"><span class="dist">${icon('where')} ${distLabel(l.at)}</span>${priceHtml(l)}</div></div></a>`,
            )
            .join('')}</div>`;
    return `<div class="page">
      <div class="page-head"><h1>Market</h1>${searchBar('szukaj: nazwa, część, użytkownik')}<span class="grow"></span>${viewToggle()}
        <a class="btn ghost" href="#/rozmowy">${icon('message')} Rozmowy${unreadCount() ? ` <span class="pill">${unreadCount()}</span>` : ''}</a>
        <a class="btn" href="#/wystaw">${icon('plus')} Wystaw</a></div>
      <div class="chips">${[['all', 'wszystkie'], ...Object.entries(TYPE_LABEL)].map(([k, v]) => `<button class="chip type-chip ${k} ${state.type === k ? 'on' : ''}" data-type="${k}">${v}</button>`).join('')}
        <span class="label" style="align-self:center;margin-left:auto">od ${state.where} · ${items.length} ogłoszeń</span></div>
      ${body}</div>`;
  }

  function inventory() {
    const items = D.inventory.filter((it) => match(it.name, it.sub, it.category));
    const pieces = D.inventory.reduce((s, it) => s + it.qty, 0);
    const rows = items
      .map(
        (it, _i, _a, ci = myItems().find((x) => x.id === invIdOf(it)) || it) => `<tr>
        <td style="width:70px">${imgOrEmpty(it.photo, 'thumb', it.kind === 'device' ? 'device' : 'chip')}</td>
        <td class="nm"><a href="#/zapas/${invIdOf(it)}"><b>${esc(it.name)}</b></a><span>${esc(it.sub || it.category)}</span></td>
        <td><span class="tag">${it.kind === 'device' ? 'urządzenie' : 'komponent'}</span></td>
        <td class="qty">${ci.qty}<span class="muted" style="font-size:11px;font-weight:400"> szt.</span></td>
        <td>${ci.public ? `<span class="vis">${icon('eye')} publiczne</span>` : '<span class="vis off">prywatne</span>'}${ci.faults && ci.faults.length ? ` <span class="tag fault">${ci.faults.length} ${ci.faults.length === 1 ? 'usterka' : 'usterki'}</span>` : ''}</td>
        <td><div class="acts"><a class="mini" href="#/wystaw/zapas-${invIdOf(it)}">${icon('tag')} wystaw</a><a class="mini" href="#/zapas/${invIdOf(it)}">${icon('arrow')} szczegóły</a></div></td></tr>`,
      )
      .join('');
    return `<div class="page">
      <div class="page-head"><h1>Inventory</h1>${searchBar('szukaj w zapasie', false)}<span class="grow"></span>
        <a class="btn ghost" href="#/skan">${icon('scan')} Skanuj</a>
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
      .map((p) => `<a class="part ${have.has(p) ? 'have' : 'miss'}" href="${compHref(p)}">${have.has(p) ? icon('check') : icon('chip')} ${esc(p)}</a>`)
      .join('')}</div>`;
  }
  function craftCard(instr) {
    const p = progress(instr);
    const pct = Math.round((p.got / p.need) * 100);
    return `<article class="craft" data-href="${instrHref(instr.id)}"><a class="t" href="${instrHref(instr.id)}">${esc(instr.title)}</a>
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
      <div class="page-head"><h1>Crafting</h1>${searchBar('szukaj projektu albo części', false)}<span class="grow"></span><a class="btn" href="#/nowa-instrukcja">${icon('plus')} Dodaj instrukcję</a></div>
      <section class="feature">
        <div class="art"><span class="tag sell badge-month">${icon('star')} craft miesiąca</span><span class="glyphs">${icon('chip')}</span></div>
        <div class="info"><span class="kicker">Craft of the month</span><h2>${esc(month.title)}</h2>
          <span class="muted">${icon('user')} ${esc(month.author)}</span>
          <span class="label">Potrzebne części</span>${partsHtml(month)}
          <div style="margin-top:auto;display:flex;gap:8px"><a class="btn" href="${instrHref(month.id)}">Otwórz instrukcję</a></div></div>
      </section>
      <div class="section-title"><h3>Z Twojego inventory</h3><span class="line"></span></div>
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
            .map((d) => `<a class="tile" href="${devHref(d.id || devIdByPhoto(d.photo))}">${imgOrEmpty(d.photo, 'ph', 'device')}<div class="body"><span class="title">${esc(d.name)}</span><span class="muted" style="font-size:11px">${esc(d.category)}</span></div></a>`)
            .join('')}</div>`
        : `<div class="rows cat-rows">${items
            .map((d) => `<a class="row" href="${devHref(d.id || devIdByPhoto(d.photo))}">${imgOrEmpty(d.photo, 'ph', 'device')}<div class="body"><span class="title">${esc(d.name)}</span><span class="muted">${esc(d.category)}</span></div><div class="side"><span class="label">urządzenie</span></div></a>`)
            .join('')}</div>`
      : viewOf() === 'tiles'
        ? `<div class="tiles">${items
            .map((c) => `<a class="tile" href="${compHref(c.pn)}"><div class="ph empty-photo">${icon('chip')}</div><div class="body"><span class="pn">${esc(c.pn)}</span><span class="title" style="font-weight:400">${esc(c.name)}</span><span class="muted" style="font-size:11px">${esc(c.maker)} · ${esc(c.category)}</span></div></a>`)
            .join('')}</div>`
        : `<div class="rows cat-rows">${items
            .map((c) => `<a class="row" href="${compHref(c.pn)}"><div class="ph empty-photo">${icon('chip')}</div><div class="body"><span class="pn">${esc(c.pn)}</span><span>${esc(c.name)}</span></div><div class="side"><span class="muted" style="font-size:12px">${esc(c.maker)}</span><span class="tag">${esc(c.category)}</span></div></a>`)
            .join('')}</div>`;
    return `<div class="page">
      <div class="page-head"><h1>Katalog</h1>${searchBar(isDev ? 'szukaj urządzenia: producent, model' : 'szukaj części: oznaczenie, nazwa', false)}<span class="grow"></span>
        <a class="btn ghost" href="#/skan">${icon('scan')} Skanuj</a>
        <a class="btn" href="#/dodaj/${isDev ? 'urzadzenie' : 'komponent'}">${icon('plus')} Dodaj</a>
        <div class="seg" role="group" aria-label="Rodzaj">
          <button data-kind="devices" class="${isDev ? 'on' : ''}">${icon('device')} Urządzenia</button>
          <button data-kind="components" class="${!isDev ? 'on' : ''}">${icon('chip')} Komponenty</button></div>
        ${viewToggle()}</div>
      <div class="chips">${chips}</div>${body}</div>`;
  }

  function forum() {
    const rows = CT.threads
      .filter((t) => match(t.title, t.user))
      .map((t) => `<a class="row" href="${threadHref(t.id)}"><div class="ic">${icon('message')}</div>
        <div class="body"><span class="title">${esc(t.title)}</span><span class="user">${icon('user')} ${esc(t.user)} · ${dateLabel(t.created)}</span></div>
        <div class="side"><span class="label">odpowiedzi</span><span class="price other">${t.posts.length - 1}</span></div></a>`)
      .join('');
    return `<div class="page"><div class="page-head"><h1>Forum</h1>${searchBar('szukaj wątku', false)}<span class="grow"></span>
      <a class="btn" href="#/nowy-watek">${icon('plus')} Nowy wątek</a></div><div class="rows threads">${rows}</div></div>`;
  }


  // ---------- okna szczegółów ----------

  function crumbs(parts) {
    return `<nav class="crumbs">${parts
      .map(([label, href]) => (href ? `<a href="${href}">${esc(label)}</a>` : `<span>${esc(label)}</span>`))
      .join(`<span class="sep">/</span>`)}</nav>`;
  }
  function trustHtml(points) {
    const [label, cls] = trust(points);
    return `<span class="trust ${cls}">${icon('check')} ${label} <em>${points} pkt zaufania</em></span>`;
  }
  function docLinks(doc, ads) {
    const links = [];
    if (doc) links.push(`<a class="doc" href="${esc(doc)}" target="_blank" rel="noopener noreferrer">${icon('catalog')}<span><b>Dokumentacja producenta</b><small>${esc(new URL(doc).hostname)}</small></span>${icon('arrow')}</a>`);
    if (ads) links.push(`<a class="doc alt" href="${esc(ads)}" target="_blank" rel="noopener noreferrer">${icon('catalog')}<span><b>AllDatasheet</b><small>podgląd zapasowy</small></span>${icon('arrow')}</a>`);
    return links.length ? `<div class="docs">${links.join('')}</div>` : '<p class="muted small">Brak dokumentacji.</p>';
  }
  function listingMini(l) {
    return `<a class="mini-listing" href="${listingHref(l.id)}">${imgOrEmpty(l.photo, 'thumb')}
      <span class="t"><span class="tag ${l.type}">${TYPE_LABEL[l.type]}</span><b>${esc(l.title)}</b>
      <small>${icon('user')} ${esc(l.user)} · ${icon('where')} ${distLabel(l.at)}</small></span>${priceHtml(l)}</a>`;
  }
  function holdersHtml(holders) {
    if (!holders.length) return '<p class="muted small">Brak w zapasach.</p>';
    return `<ul class="holders">${holders
      .map((h) => `<li><a href="${h.user === D.me.nick ? '#/profil' : `#/profil/${encodeURIComponent(h.user)}`}"><span class="ava">${esc(h.user[0].toUpperCase())}</span><b>${esc(h.user)}</b><span class="q">${h.qty} szt.</span></a></li>`)
      .join('')}</ul>`;
  }
  function sideBlocks(listingIds, holders, sellKey) {
    const listings = D.listings.filter((l) => listingIds.includes(l.id));
    return `<aside class="d-side">
      <div class="section-title"><h3>Na markecie</h3><span class="line"></span></div>
      ${listings.length ? listings.map(listingMini).join('') : '<p class="muted small">Brak w markecie.</p>'}
      <a class="btn ghost wide" href="#/wystaw/${sellKey}">${icon('tag')} Wystaw swój egzemplarz</a>
      <div class="section-title" style="margin-top:28px"><h3>Kto ma</h3><span class="line"></span></div>
      ${holdersHtml(holders)}</aside>`;
  }

  function deviceView(id) {
    const d = DT.devices[id];
    if (!d) return notFound();
    const meta = d.photo ? D.photos[d.photo] : null;
    const groups = {};
    d.components.forEach((c) => (groups[c.category || 'inne'] ||= []).push(c));
    const parts = Object.entries(groups)
      .map(([cat, list]) => `<div class="group"><span class="label">${esc(cat)} · ${list.length}</span>${list
        .map((c) => `<a class="part-row" href="${compHref(c.pn)}"><span class="pn">${esc(c.pn)}</span><span class="nm">${esc(c.name)}</span><span class="qty">${c.qty}×</span>${icon('right')}</a>`)
        .join('')}</div>`)
      .join('');
    const pieces = d.components.reduce((n, c) => n + c.qty, 0);
    return `<div class="page detail">
      ${crumbs([['Katalog', '#/katalog'], ['Urządzenia', '#/katalog'], [d.category || 'inne', null]])}
      <section class="d-hero">
        <figure class="d-photo">${d.photo ? `<img src="${photo(d.photo)}" alt="${esc(d.name)}">` : `<div class="empty-photo">${icon('device')}</div>`}
          ${meta ? `<figcaption>fot. ${esc(meta.author)} · ${esc(meta.license)} · Wikimedia Commons</figcaption>` : ''}</figure>
        <div class="d-info">
          <span class="kicker">${esc(d.category || 'urządzenie')}<a class="edit-link" href="#/dodaj/urzadzenie/${d.id}">${icon('pencil')} edytuj</a></span>
          <h1>${esc(d.name)}</h1>
          <div class="maker">${icon('tag')} ${esc(d.manufacturer)}</div>
          ${trustHtml(d.trust)}
          <p class="desc">${esc(d.description || 'Brak opisu.')}</p>
          ${d.tradeNames.length || d.eans.length ? `<dl class="meta">${d.tradeNames.length ? `<dt>Nazwy handlowe</dt><dd>${d.tradeNames.map(esc).join(', ')}</dd>` : ''}${d.eans.length ? `<dt>EAN</dt><dd>${d.eans.map(esc).join(', ')}</dd>` : ''}</dl>` : ''}
          <div class="actions"><button class="btn">${icon('plus')} Mam to</button><a class="btn ghost" href="#/wystaw/urzadzenie-${d.id}">${icon('tag')} Wystaw</a><button class="btn ghost">${icon('check')} Potwierdzam</button></div>
          ${docLinks(d.doc)}
        </div>
      </section>
      <div class="stats">
        <div><b>${d.components.length}</b><span class="label">typów części w środku</span></div>
        <div><b>${pieces}</b><span class="label">sztuk do odzysku</span></div>
        <div><b>${d.holders.length}</b><span class="label">osób ma w zapasie</span></div>
        <div><b>${medianText(d.medians)}</b><span class="label">${medianNote(d.medians)}</span></div>
      </div>
      ${chartPanels('device:' + d.id, 'device', d, d.listings)}
      <div class="d-cols">
        <section><div class="section-title"><h3>Co jest w środku</h3><span class="line"></span></div>
          ${parts || '<p class="muted">Brak części.</p>'}</section>
        ${sideBlocks(d.listings, d.holders, `urzadzenie-${d.id}`)}
      </div></div>`;
  }

  function componentView(pn) {
    const c = DT.components[pn];
    if (!c) return notFound();
    const devices = c.devices
      .map((d) => {
        const dd = DT.devices[d.id];
        return `<a class="tile" href="${dd ? devHref(d.id) : '#/katalog'}">${imgOrEmpty(dd && dd.photo, 'ph', 'device')}
          <div class="body"><span class="title">${esc(dd ? dd.name : d.name)}</span><span class="muted small">${d.qty}× w urządzeniu</span></div></a>`;
      })
      .join('');
    const instrs = D.instructions.filter((i) => c.instructions.includes(i.id));
    return `<div class="page detail">
      ${crumbs([['Katalog', '#/katalog'], ['Komponenty', '#/katalog'], [c.category || 'inne', null]])}
      <section class="d-hero">
        <figure class="d-photo chip-art"><div class="chip-glyph">${icon('chip')}</div><div class="chip-pn">${esc(c.pn)}</div></figure>
        <div class="d-info">
          <span class="kicker">${esc(c.category || 'komponent')}<a class="edit-link" href="#/dodaj/komponent/${encodeURIComponent(c.pn)}">${icon('pencil')} edytuj</a></span>
          <h1 class="pn-title">${esc(c.pn)}</h1>
          <div class="sub">${esc(c.name)}</div>
          <div class="maker">${icon('tag')} ${esc(c.maker || 'producent nieznany')}</div>
          ${trustHtml(c.trust)}
          <p class="desc">${esc(c.description || 'Brak opisu.')}</p>
          <div class="actions"><button class="btn">${icon('plus')} Mam to</button><a class="btn ghost" href="#/wystaw/komponent-${encodeURIComponent(c.pn)}">${icon('tag')} Wystaw</a><button class="btn ghost">${icon('check')} Potwierdzam</button></div>
          ${docLinks(c.doc, c.ads)}
        </div>
      </section>
      <div class="stats">
        <div><b>${c.devices.length}</b><span class="label">urządzeń z tą częścią</span></div>
        <div><b>${instrs.length}</b><span class="label">instrukcji</span></div>
        <div><b>${c.holders.length}</b><span class="label">osób ma w zapasie</span></div>
        <div><b>${medianText(c.medians)}</b><span class="label">${medianNote(c.medians)}</span></div>
      </div>
      ${chartPanels('component:' + c.pn, 'component', c, c.listings)}
      <div class="d-cols">
        <section>
          <div class="section-title"><h3>Występuje w urządzeniach</h3><span class="line"></span></div>
          ${devices ? `<div class="tiles small">${devices}</div>` : '<p class="muted">Brak urządzeń.</p>'}
          <div class="section-title" style="margin-top:30px"><h3>Do czego się przyda</h3><span class="line"></span></div>
          ${instrs.length ? `<div class="crafts">${instrs.map(craftCard).join('')}</div>` : '<p class="muted">Brak instrukcji.</p>'}
        </section>
        ${sideBlocks(c.listings, c.holders, `komponent-${encodeURIComponent(c.pn)}`)}
      </div></div>`;
  }

  // ---------- okno ogłoszenia ----------

  // Rozmowy przy ogłoszeniu: wystawiający widzi osobną rozmowę z każdą osobą.
  function conversations(l) {
    const msgs = CT.messages[l.id] || [];
    const me = D.me.nick;
    if (l.user !== me) return [[l.user, msgs.filter((m) => m.from === me || m.to === me)]];
    const by = {};
    msgs.forEach((m) => { const other = m.from === me ? m.to : m.from; (by[other] ||= []).push(m); });
    return Object.entries(by);
  }
  function chatHtml(l) {
    const convs = conversations(l);
    const mine = l.user === D.me.nick;
    if (!convs.length) return '<p class="muted">Brak rozmów.</p>';
    if (!convs.some(([u]) => u === state.chatWith)) state.chatWith = convs[0][0];
    const [withUser, msgs] = convs.find(([u]) => u === state.chatWith);
    const tabs = mine && convs.length > 1
      ? `<div class="tabs chat-tabs">${convs.map(([u, m]) => `<button data-chat="${esc(u)}" class="${u === withUser ? 'on' : ''}">${esc(u)} · ${m.length}</button>`).join('')}</div>`
      : '';
    const body = msgs.length
      ? msgs.map((m) => `<div class="cmsg ${m.from === D.me.nick ? 'mine' : ''}"><span class="who">${esc(m.from)} <em>${dateLabel(m.at)}</em></span>${esc(m.body)}</div>`).join('')
      : '<p class="muted small">Brak wiadomości.</p>';
    return `${tabs}<div class="chat"><div class="chat-msgs">${body}</div>
      <form class="chat-form" data-listing="${l.id}" data-to="${esc(withUser)}">
        <input id="chat-input" placeholder="wiadomość do ${esc(withUser)}…" autocomplete="off" aria-label="Wiadomość">
        <button class="btn" type="submit">${icon('send')} Wyślij</button></form></div>`;
  }
  function priceCompare(l, item) {
    const all = item && item.medians && item.medians.all;
    const med = all && all[0] != null ? all[0] : null;
    if (l.type === 'sell') {
      if (med == null) return '<span class="muted">brak mediany</span>';
      const d = Math.round(((l.price - med) / med) * 100);
      const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
      return `mediana sprzedaży ${med.toLocaleString('pl-PL')} zł <span class="delta ${cls}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${Math.abs(d)}%</span>`;
    }
    return med != null ? `mediana sprzedaży ${med.toLocaleString('pl-PL')} zł` : '';
  }
  function nearestCity(at) {
    return Object.entries(D.cities).sort((a, b) => km(a[1], at) - km(b[1], at))[0][0];
  }
  // Mapy z kafelków OSM bez biblioteki: rzut Mercatora na piksele kafelków.
  function project(lat, lon, z) {
    const n = 2 ** z * 256;
    const r = (lat * Math.PI) / 180;
    return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
  }
  function tilesAround(center, z, rx, ry) {
    const [cx, cy] = project(center[0], center[1], z);
    const tx = Math.floor(cx / 256);
    const ty = Math.floor(cy / 256);
    let html = '';
    for (let dx = -rx; dx <= rx; dx++) {
      for (let dy = -ry; dy <= ry; dy++) {
        html += `<img src="https://tile.openstreetmap.org/${z}/${tx + dx}/${ty + dy}.png" alt="" style="left:calc(50% + ${Math.round((tx + dx) * 256 - cx)}px);top:calc(50% + ${Math.round((ty + dy) * 256 - cy)}px)">`;
      }
    }
    return `<div class="tiles-layer">${html}</div>`;
  }
  const osmCredit = (lat, lon, z) => `<a class="osm" href="https://www.openstreetmap.org/#map=${z}/${lat}/${lon}" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>`;
  function mapFrame(at, type) {
    return `<div class="mini-map">${tilesAround(at, 13, 2, 1)}<span class="pin ${type}">${icon('where')}</span>${osmCredit(at[0], at[1], 13)}</div>`;
  }
  function marketMap(items) {
    const z = 7;
    const center = [52.05, 19.3];
    const [cx, cy] = project(center[0], center[1], z);
    const pos = (at) => { const [x, y] = project(at[0], at[1], z); return `left:calc(50% + ${Math.round(x - cx)}px);top:calc(50% + ${Math.round(y - cy)}px)`; };
    const pins = items
      .map((l) => `<button class="pin ${l.type} ${state.pin === l.id ? 'on' : ''}" data-pin="${l.id}" style="${pos(l.at)}" title="${esc(l.title)}">${icon('where')}</button>`)
      .join('');
    const sel = items.find((l) => l.id === state.pin);
    return `<div class="big-map">${tilesAround(center, z, 4, 3)}
      <span class="here" style="${pos(D.cities[state.where])}" title="${esc(state.where)}">${icon('gps')}<b>${esc(state.where)}</b></span>
      ${pins}
      ${sel ? `<div class="map-card">${listingMini(sel)}<a class="btn wide" href="${listingHref(sel.id)}">Otwórz ogłoszenie ${icon('arrow')}</a></div>` : ''}
      ${osmCredit(center[0], center[1], z)}</div>`;
  }

  function listingView(id) {
    const l = D.listings.find((x) => x.id === Number(id));
    if (!l) return notFound();
    const x = CT.listings[l.id] || { faults: [], trust: 0, created: '' };
    const mine = l.user === D.me.nick;
    if (routeParam(2)) state.chatWith = routeParam(2);
    const item = l.device ? DT.devices[l.device] : DT.components[l.pn];
    const href = itemHref(l);
    const credit = l.photo ? D.photos[l.photo] : null;
    const bigPrice = { sell: `${l.price} zł`, give: 'za darmo', trade: 'wymiana', seek: 'szuka' }[l.type];
    const actions = mine
      ? `<button class="btn" data-modal-open="1">${icon('check')} ${l.type === 'give' ? 'Oddane' : 'Sprzedane'}</button><button class="btn ghost">Edytuj</button><button class="btn ghost">${icon('close')} Zamknij</button>`
      : `<button class="btn" data-focus="chat-input">${icon('message')} Napisz</button><button class="btn ghost">${icon('check')} Potwierdzam</button>${href ? `<a class="btn ghost" href="${href}">${icon(l.device ? 'device' : 'chip')} W katalogu</a>` : ''}`;
    const faults = x.faults.length
      ? `<div class="faults"><span class="label">Usterki egzemplarza</span><ul>${x.faults.map((f) => `<li>${icon('close')} ${esc(f.text)}${f.pn ? ` <a href="${compHref(f.pn)}">${esc(f.pn)}</a>` : ''}</li>`).join('')}</ul></div>`
      : '';
    return `<div class="page detail">
      ${crumbs([['Market', '#/market'], [TYPE_LABEL[l.type], null], [l.title, null]])}
      <section class="d-hero">
        <figure class="d-photo ${l.photo ? '' : 'chip-art'}">${l.photo ? `<img src="${photo(l.photo)}" alt="${esc(l.item)}">` : `<div class="chip-glyph">${icon('chip')}</div><div class="chip-pn">${esc(l.item)}</div>`}
          ${credit ? `<figcaption>fot. ${esc(credit.author)} · ${esc(credit.license)} · Wikimedia Commons</figcaption>` : ''}</figure>
        <div class="d-info">
          <span class="l-top"><span class="tag ${l.type}">${TYPE_LABEL[l.type]}</span><span class="muted">wystawione ${dateLabel(x.created)}</span></span>
          <h1>${esc(l.title)}</h1>
          <div class="l-price"><b class="${l.type}">${bigPrice}</b><span>${priceCompare(l, item)}</span></div>
          ${href ? `<a class="item-link" href="${href}">${icon(l.device ? 'device' : 'chip')}<span><small>przedmiot w katalogu</small><b>${esc(item.name || l.item)}</b></span>${icon('arrow')}</a>` : ''}
          ${trustHtml(x.trust)}
          <p class="desc">${esc(x.description || 'Brak opisu.')}</p>
          ${faults}
          ${l.closed ? `<div class="closed">${icon('check')} ${l.type === 'give' ? 'Oddane' : `Sprzedane za ${l.closed.price} zł`} · ${esc(l.closed.buyer)}</div>` : `<div class="actions">${actions}</div>`}
        </div>
      </section>
      ${state.modal && mine && !l.closed ? soldModal(l) : ''}
      <div class="d-cols">
        <section>
          <div class="section-title"><h3>${mine ? 'Rozmowy z zainteresowanymi' : `Rozmowa z ${esc(l.user)}`}</h3><span class="line"></span></div>
          ${chatHtml(l)}
        </section>
        <aside class="d-side">
          <div class="section-title"><h3>${l.type === 'seek' ? 'Szuka' : 'Wystawia'}</h3><span class="line"></span></div>
          ${userCard(l.user, mine ? 'to Ty' : '')}
          <div class="section-title" style="margin-top:28px"><h3>Lokalizacja</h3><span class="line"></span></div>
          <div class="where-line">${icon('where')} <b>${esc(nearestCity(l.at))}</b><span class="muted">${distLabel(l.at)} od ${esc(state.where)}</span></div>
          ${mapFrame(l.at, l.type)}
        </aside>
      </div></div>`;
  }

  // ---------- okno instrukcji ----------

  // Markdown z bazy: nagłówki, listy i akapity wystarczą dla instrukcji z seedów.
  function markdown(src) {
    let html = '';
    let list = null;
    const close = () => { if (list) { html += `</${list}>`; list = null; } };
    src.split('\n').forEach((line) => {
      let m;
      if ((m = line.match(/^#{1,6}\s+(.*)/))) { close(); html += `<h3>${esc(m[1])}</h3>`; }
      else if ((m = line.match(/^[-*]\s+(.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${esc(m[1])}</li>`; }
      else if ((m = line.match(/^\d+\.\s+(.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${esc(m[1])}</li>`; }
      else if (line.trim()) { close(); html += `<p>${esc(line)}</p>`; }
      else close();
    });
    close();
    return html;
  }
  function instructionView(id) {
    const i = D.instructions.find((x) => x.id === Number(id));
    if (!i) return notFound();
    const x = CT.instructions[i.id];
    const qtyHave = Object.fromEntries(D.inventory.filter((it) => it.kind === 'component').map((it) => [it.name, it.qty]));
    const p = progress(i);
    const pct = Math.round((p.got / p.need) * 100);
    const mine = i.author === D.me.nick;
    const rows = i.parts
      .map((pn) => {
        const c = DT.components[pn];
        const need = x.qty[pn] || 1;
        const has = qtyHave[pn] || 0;
        const ok = has >= need;
        return `<a class="part-row need ${ok ? 'ok' : 'miss'}" href="${compHref(pn)}"><span class="pn">${esc(pn)}</span><span class="nm">${esc(c ? c.name : '')}</span>
          <span class="qty">${need}×</span><span class="st">${ok ? `${icon('check')} masz ${has}` : `${icon('close')} brakuje`}</span></a>`;
      })
      .join('');
    const missing = i.parts.filter((pn) => (qtyHave[pn] || 0) < (x.qty[pn] || 1));
    const who = missing
      .map((pn) => {
        const c = DT.components[pn];
        const offers = D.listings.filter((l) => l.pn === pn && l.type !== 'seek');
        return `<div class="who-block"><span class="label">${esc(pn)}</span>
          ${offers.map(listingMini).join('')}${holdersHtml(c ? c.holders : [])}</div>`;
      })
      .join('');
    return `<div class="page detail">
      ${crumbs([['Crafting', '#/crafting'], ['Instrukcje', '#/crafting'], [i.title, null]])}
      <section class="i-hero">
        <div class="d-info">
          <span class="kicker">${i.id === D.craftOfMonth ? `${icon('star')} craft miesiąca` : 'instrukcja'}</span>
          <h1>${esc(i.title)}</h1>
          ${userCard(i.author, `dodano ${dateLabel(x.created)}`)}
          <div class="actions">${mine ? `<a class="btn" href="#/nowa-instrukcja/${i.id}">${icon('pencil')} Edytuj</a>` : ''}<button class="btn ${mine ? 'ghost' : ''}">${icon('arrow')} Pobierz offline</button></div>
        </div>
        <div class="i-progress ${p.got === p.need ? 'full' : ''}">
          <span class="label">z Twojego inventory</span>
          <b>${p.got}<small>/${p.need}</small></b>
          <span class="sub">${p.got === p.need ? 'masz wszystkie części' : `brakuje ${p.need - p.got} części`}</span>
          <div class="meter ${p.got === p.need ? 'full' : ''}"><i style="width:${pct}%"></i></div>
        </div>
      </section>
      <div class="d-cols">
        <section>
          <div class="section-title"><h3>Potrzebne części</h3><span class="line"></span></div>
          <div class="group">${rows}</div>
          <div class="section-title" style="margin-top:30px"><h3>Jak zrobić</h3><span class="line"></span></div>
          <article class="md">${markdown(x.body)}</article>
        </section>
        <aside class="d-side">
          <div class="section-title"><h3>Kto ma brakujące</h3><span class="line"></span></div>
          ${missing.length ? who : `<p class="muted small">Masz wszystko.</p>`}
        </aside>
      </div></div>`;
  }

  // ---------- okno wątku ----------

  function threadView(id) {
    const t = CT.threads.find((x) => x.id === Number(id));
    if (!t) return notFound();
    const posts = t.posts
      .map((p, k) => `<article class="post ${p.user === D.me.nick ? 'mine' : ''}">
        <div class="post-who">${userCard(p.user)}${k === 0 ? '<span class="tag">autor wątku</span>' : ''}</div>
        <div class="post-body"><span class="muted small">${dateLabel(p.at)}${k ? ` · odpowiedź ${k}` : ''}</span><p>${esc(p.body)}</p></div></article>`)
      .join('');
    return `<div class="page detail">
      ${crumbs([['Forum', '#/forum'], [t.title, null]])}
      <div class="page-head thread-head"><h1>${esc(t.title)}</h1><span class="grow"></span>
        <span class="muted">${icon('user')} ${esc(t.user)} · ${dateLabel(t.created)} · ${t.posts.length - 1} odpowiedzi</span></div>
      <div class="posts">${posts}</div>
      <form class="reply" data-thread="${t.id}">
        <div class="post-who">${userCard(D.me.nick)}</div>
        <div class="reply-box"><textarea id="reply-input" rows="4" placeholder="Twoja odpowiedź…" aria-label="Odpowiedź"></textarea>
          <button class="btn" type="submit">${icon('send')} Odpowiedz</button></div></form>
    </div>`;
  }

  // ---------- profil i ranking ----------

  const ACTION_LABEL = {
    instruction_added: 'Instrukcja', component_added: 'Nowy komponent', device_added: 'Nowe urządzenie', doc_added: 'Dokumentacja',
    forum_post_added: 'Post na forum', listing_added: 'Ogłoszenie', item_sold: 'Sprzedaż', item_bought: 'Kupno',
  };
  const ranking = () => Object.entries(CT.users).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const profileHref = (nick) => (nick === D.me.nick ? '#/profil' : `#/profil/${encodeURIComponent(nick)}`);
  function pointsRef(e) {
    if (e.action === 'instruction_added') { const i = D.instructions.find((x) => x.id === e.ref); return i ? `<a href="${instrHref(i.id)}">${esc(i.title)}</a>` : ''; }
    if (['listing_added', 'item_sold', 'item_bought'].includes(e.action)) { const l = D.listings.find((x) => x.id === e.ref); return l ? `<a href="${listingHref(l.id)}">${esc(l.title)}</a>` : `<span class="muted">ogłoszenie #${e.ref} (zamknięte)</span>`; }
    if (e.action === 'forum_post_added') return '<span class="muted">post</span>';
    return '';
  }
  function profileView(nick) {
    nick = nick || D.me.nick;
    if (!(nick in CT.users)) return notFound();
    const mine = nick === D.me.nick;
    const pts = CT.users[nick];
    const lvl = levelOf(nick);
    const pos = ranking().findIndex(([n]) => n === nick) + 1;
    const listings = D.listings.filter((l) => l.user === nick);
    const instrs = D.instructions.filter((i) => i.author === nick);
    const posts = CT.threads.reduce((n, t) => n + t.posts.filter((p) => p.user === nick).length, 0);
    const sold = (CT.points[nick] || []).filter((e) => e.action === 'item_sold').length;
    const inv = (CT.inventories[nick] || []).filter((i) => mine || i.public);
    const history = (CT.points[nick] || []).slice().reverse()
      .map((e) => `<tr><td><span class="tag">${ACTION_LABEL[e.action] || e.action}</span></td><td>${pointsRef(e)}</td><td class="muted">${dateLabel(e.at)}</td><td class="plus">+${e.points}</td></tr>`)
      .join('');
    const invTiles = inv
      .map((i) => {
        const dd = i.device && DT.devices[i.device];
        const href = i.device ? (dd ? devHref(i.device) : '#/katalog') : compHref(i.pn);
        return `<a class="tile" href="${mine ? `#/zapas/${i.id}` : href}">${dd && dd.photo ? `<img class="ph" src="${photo(dd.photo)}" alt="">` : `<div class="ph empty-photo">${icon(i.device ? 'device' : 'chip')}</div>`}
          <div class="body"><span class="title">${esc(i.name)}</span><span class="muted small">${i.qty} szt.${i.public ? '' : ' · prywatne'}</span></div></a>`;
      })
      .join('');
    const top = ranking().slice(0, 6)
      .map(([n, p], k) => `<a class="rank-row ${n === nick ? 'on' : ''}" href="${profileHref(n)}"><span class="pos">${k + 1}</span><b>${esc(n)}</b><span>${p} pkt</span></a>`)
      .join('');
    return `<div class="page detail">
      ${crumbs([['Profil', null], [nick, null]])}
      <section class="p-hero">
        <div class="p-ava">${esc(nick[0].toUpperCase())}</div>
        <div class="p-main">
          ${mine ? `<span class="kicker">${esc(D.me.name)}</span>` : '<span class="kicker">warsztatowiec</span>'}
          <h1>${esc(nick)}</h1>
          <div class="p-level"><b>Poziom ${lvl}</b><span>${pts} pkt · ${100 - (pts % 100)} pkt do poziomu ${lvl + 1}</span></div>
          <div class="meter"><i style="width:${pts % 100}%"></i></div>
        </div>
        <div class="p-pos"><span class="label">w rankingu</span><b>#${pos}</b><a href="#/ranking">cały ranking ${icon('arrow')}</a></div>
      </section>
      <div class="stats">
        <div><b>${pts}</b><span class="label">punktów</span></div>
        <div><b>${listings.length}</b><span class="label">aktywnych ogłoszeń</span></div>
        <div><b>${instrs.length}</b><span class="label">instrukcji</span></div>
        <div><b>${sold}</b><span class="label">sprzedanych · ${posts} postów</span></div>
      </div>
      <div class="d-cols">
        <section>
          ${mine ? `<div class="section-title"><h3>Historia punktów</h3><span class="line"></span></div>
          <table class="inv points-table"><tbody>${history}</tbody></table>` : ''}
          <div class="section-title" ${mine ? 'style="margin-top:30px"' : ''}><h3>${mine ? 'Moje ogłoszenia' : 'Ogłoszenia'}</h3><span class="line"></span></div>
          ${listings.length ? listings.map(listingMini).join('') : '<p class="muted">Brak aktywnych ogłoszeń.</p>'}
          <div class="section-title" style="margin-top:30px"><h3>${mine ? 'Moje instrukcje' : 'Instrukcje'}</h3><span class="line"></span></div>
          ${instrs.length ? `<div class="crafts">${instrs.map(craftCard).join('')}</div>` : '<p class="muted">Brak instrukcji.</p>'}
          ${mine ? '' : `<div class="section-title"><h3>Publiczny zapas</h3><span class="line"></span></div>
          ${invTiles ? `<div class="tiles small">${invTiles}</div>` : '<p class="muted">Brak publicznego zapasu.</p>'}`}
        </section>
        <aside class="d-side">
          <div class="section-title"><h3>Ranking</h3><span class="line"></span></div>
          <div class="rank-mini">${top}</div>
          ${mine ? `<div class="section-title" style="margin-top:28px"><h3>Konto</h3><span class="line"></span></div>
          <div class="links">
            <a class="doc" href="#/ustawienia">${icon('server')}<span><b>Zmień serwer</b><small>${esc(D.server.host)}</small></span>${icon('arrow')}</a>
            <a class="doc" href="#/uzytkownik">${icon('user')}<span><b>Zmień użytkownika</b><small>teraz: ${esc(nick)}</small></span>${icon('arrow')}</a>
            <a class="doc" href="#/ustawienia">${icon('inventory')}<span><b>Pobrane dane</b><small>${state.offline.catalog ? `pobrane ${state.offline.catalog}` : 'nie pobrano'}</small></span>${icon('arrow')}</a>
          </div>` : ''}
        </aside>
      </div></div>`;
  }
  function rankingView() {
    const list = ranking();
    const max = list[0][1] || 1;
    const rows = list
      .map(([n, p], k) => `<a class="rank-line ${n === D.me.nick ? 'mine' : ''}" href="${profileHref(n)}">
        <span class="pos">${k + 1}</span><span class="ava">${esc(n[0].toUpperCase())}</span>
        <span class="who"><b>${esc(n)}</b><small>Poziom ${levelOf(n)}${n === D.me.nick ? ' · to Ty' : ''}</small></span>
        <span class="bar"><i style="width:${Math.round((p / max) * 100)}%"></i></span><span class="pts">${p} pkt</span></a>`)
      .join('');
    return `<div class="page">
      <div class="page-head"><h1>Ranking</h1></div>
      <div class="ranking">${rows}</div></div>`;
  }

  // ---------- okno pozycji zapasu ----------

  const myItems = () => CT.inventories[D.me.nick] || [];
  const invIdOf = (it) => (myItems().find((x) => (it.device ? x.device === it.device : x.pn === it.name)) || {}).id;
  function inventoryItemView(id) {
    const it = myItems().find((x) => x.id === Number(id));
    if (!it) return notFound();
    const dd = it.device ? DT.devices[it.device] : null;
    const cc = it.pn ? DT.components[it.pn] : null;
    const href = it.device ? devHref(it.device) : compHref(it.pn);
    const ph = dd && dd.photo;
    const parts = dd ? dd.components : [];
    const faults = it.faults.length
      ? `<ul class="fault-list">${it.faults.map((f, k) => `<li>${icon('close')}<span>${esc(f.text)}${f.pn ? ` <a href="${compHref(f.pn)}">${esc(f.pn)}</a>` : ''}</span><button class="mini" data-fault-del="${k}" title="Usuń usterkę">usuń</button></li>`).join('')}</ul>`
      : '<p class="muted">Brak usterek.</p>';
    return `<div class="page detail">
      ${crumbs([['Inventory', '#/inventory'], [it.device ? 'urządzenie' : 'komponent', null], [it.name, null]])}
      <section class="d-hero">
        <figure class="d-photo ${ph ? '' : 'chip-art'}">${ph ? `<img src="${photo(ph)}" alt="${esc(it.name)}">` : `<div class="chip-glyph">${icon(it.device ? 'device' : 'chip')}</div><div class="chip-pn">${esc(it.name)}</div>`}</figure>
        <div class="d-info">
          <span class="kicker">mój zapas · ${it.device ? 'urządzenie' : 'komponent'}</span>
          <h1 class="${it.pn ? 'pn-title' : ''}">${esc(it.name)}</h1>
          ${cc ? `<div class="sub">${esc(cc.name)}</div>` : ''}
          <a class="item-link" href="${href}">${icon(it.device ? 'device' : 'chip')}<span><small>w katalogu</small><b>${esc(dd ? dd.name : cc ? `${cc.pn} · ${cc.category || ''}` : it.name)}</b></span>${icon('arrow')}</a>
          <div class="inv-ctl">
            <div><span class="label">Ilość</span>
              <div class="stepper"><button data-qty="-1" aria-label="Mniej">−</button><b>${it.qty}</b><button data-qty="1" aria-label="Więcej">+</button></div></div>
            <div><span class="label">Widoczność</span>
              <div class="seg vis-seg"><button data-public="1" class="${it.public ? 'on' : ''}">${icon('eye')} publiczne</button><button data-public="0" class="${it.public ? '' : 'on'}">prywatne</button></div></div>
          </div>
          <div class="actions two"><a class="btn" href="#/wystaw/zapas-${it.id}">${icon('tag')} Wystaw ogłoszenie</a><a class="btn ghost" href="#/crafting">${icon('crafting')} Co z tego zrobię</a></div>
        </div>
      </section>
      <div class="d-cols">
        <section>
          ${dd ? `<div class="section-title"><h3>Usterki egzemplarza</h3><span class="line"></span><span class="label">${it.faults.length}</span></div>
          ${faults}
          <form class="fault-form">
            <input id="fault-text" placeholder="np. uszkodzone GPU, nie łapie Wi-Fi 5 GHz…" autocomplete="off" aria-label="Opis usterki">
            ${parts.length ? `<select id="fault-pn" aria-label="Uszkodzony komponent"><option value="">komponent (opcjonalnie)</option>${parts.map((c) => `<option>${esc(c.pn)}</option>`).join('')}</select>` : ''}
            <button class="btn" type="submit">${icon('plus')} Dodaj usterkę</button></form>
          <div class="section-title" style="margin-top:30px"><h3>Co jest w środku</h3><span class="line"></span></div>
          <div class="group">${dd.components.map((c) => `<a class="part-row" href="${compHref(c.pn)}"><span class="pn">${esc(c.pn)}</span><span class="nm">${esc(c.name)}</span><span class="qty">${c.qty * it.qty}×</span>${icon('right')}</a>`).join('')}</div>`
            : `<div class="section-title"><h3>Do czego się przyda</h3><span class="line"></span></div>
          ${D.instructions.filter((i) => i.parts.includes(it.pn)).map(craftCard).join('') ? `<div class="crafts">${D.instructions.filter((i) => i.parts.includes(it.pn)).map(craftCard).join('')}</div>` : '<p class="muted">Brak instrukcji.</p>'}`}
        </section>
        <aside class="d-side">
          <div class="section-title"><h3>Wycena</h3><span class="line"></span></div>
          <div class="value-box">${medianText((dd || cc || {}).medians) === '—' ? '<b class="none">brak wyceny</b>' : `<b>${medianText((dd || cc || {}).medians)}</b>`}<span class="muted">${medianNote((dd || cc || {}).medians)} · za sztukę</span></div>
          <div class="section-title" style="margin-top:28px"><h3>Kto jeszcze ma</h3><span class="line"></span></div>
          ${holdersHtml(((dd || cc || {}).holders || []).filter((h) => h.user !== D.me.nick))}
        </aside>
      </div></div>`;
  }

  // ---------- rozmowy ----------

  // Wszystkie rozmowy z moim udziałem: para ogłoszenie + rozmówca.
  function allChats() {
    const me = D.me.nick;
    const out = [];
    Object.entries(CT.messages).forEach(([lid, msgs]) => {
      const by = {};
      msgs.filter((m) => m.from === me || m.to === me).forEach((m) => { const o = m.from === me ? m.to : m.from; (by[o] ||= []).push(m); });
      Object.entries(by).forEach(([withUser, list]) => {
        const l = D.listings.find((x) => x.id === Number(lid));
        if (l) out.push({ l, withUser, list, last: list[list.length - 1], unread: list[list.length - 1].from !== me });
      });
    });
    return out.sort((a, b) => b.last.at.localeCompare(a.last.at));
  }
  const unreadCount = () => allChats().filter((c) => c.unread).length;
  function chatsView() {
    const chats = allChats();
    const [lid, withUser] = [routeParam(), routeParam(2)];
    const open = chats.find((c) => String(c.l.id) === lid && c.withUser === withUser) || chats[0];
    const list = chats
      .map((c) => `<a class="conv ${c === open ? 'on' : ''} ${c.unread ? 'unread' : ''}" href="#/rozmowy/${c.l.id}/${encodeURIComponent(c.withUser)}">
        ${imgOrEmpty(c.l.photo, 'thumb')}
        <span class="c-body"><span class="c-top"><b>${esc(c.withUser)}</b><em>${dateLabel(c.last.at)}</em></span>
          <span class="c-title"><span class="tag ${c.l.type}">${TYPE_LABEL[c.l.type]}</span> ${esc(c.l.title)}</span>
          <span class="c-last">${c.last.from === D.me.nick ? 'Ty: ' : ''}${esc(c.last.body)}</span></span>
        ${c.unread ? '<span class="dot-new" title="nieprzeczytane"></span>' : ''}</a>`)
      .join('');
    const pane = open
      ? `<div class="conv-head">${listingMini(open.l)}</div>
        <div class="chat"><div class="chat-msgs">${open.list.map((m) => `<div class="cmsg ${m.from === D.me.nick ? 'mine' : ''}"><span class="who">${esc(m.from)} <em>${dateLabel(m.at)}</em></span>${esc(m.body)}</div>`).join('')}</div>
        <form class="chat-form" data-listing="${open.l.id}" data-to="${esc(open.withUser)}">
          <input id="chat-input" placeholder="wiadomość do ${esc(open.withUser)}…" autocomplete="off" aria-label="Wiadomość">
          <button class="btn" type="submit">${icon('send')} Wyślij</button></form></div>`
      : '<p class="muted">Brak rozmów.</p>';
    return `<div class="page">
      <div class="page-head"><h1>Rozmowy</h1><span class="grow"></span><a class="btn ghost" href="#/market">${icon('market')} Market</a></div>
      <div class="convs"><nav class="conv-list">${list}</nav><section class="conv-pane">${pane}</section></div></div>`;
  }

  // ---------- wystawianie ogłoszenia ----------

  // Przedmiot ogłoszenia: urządzenie albo komponent z katalogu, też z mojego zapasu.
  function itemOfKey(key) {
    const [kind, ref] = key.split(':');
    if (kind === 'd') { const d = DT.devices[ref]; return d && { device: Number(ref), name: d.name, photo: d.photo, medians: d.medians }; }
    if (kind === 'c') { const c = DT.components[ref]; return c && { pn: ref, name: c.pn, photo: null, medians: c.medians }; }
    return null;
  }
  function newDraft(param) {
    const d = { type: 'sell', item: '', title: '', desc: '', price: '', city: state.where, faults: [], from: param };
    if (param.startsWith('zapas-')) {
      const it = myItems().find((x) => x.id === Number(param.slice(6)));
      if (it) { d.item = it.device ? `d:${it.device}` : `c:${it.pn}`; d.faults = it.faults.map((f) => f.text); }
    } else if (param.startsWith('urzadzenie-')) d.item = `d:${param.slice(11)}`;
    else if (param.startsWith('komponent-')) d.item = `c:${param.slice(10)}`;
    const it = d.item && itemOfKey(d.item);
    if (it) d.title = it.name;
    return d;
  }
  function sellView(param) {
    param = param || '';
    if (!state.draft || state.draft.from !== param) state.draft = newDraft(param);
    const d = state.draft;
    const it = d.item && itemOfKey(d.item);
    const mine = myItems();
    const opt = (v, label) => `<option value="${esc(v)}" ${d.item === v ? 'selected' : ''}>${esc(label)}</option>`;
    const devs = Object.values(DT.devices).sort((a, b) => a.name.localeCompare(b.name));
    const comps = Object.values(DT.components).sort((a, b) => a.pn.localeCompare(b.pn));
    const med = it && it.medians && it.medians.all && it.medians.all[0] != null ? it.medians.all : null;
    const types = Object.entries(TYPE_LABEL)
      .map(([k, v]) => `<button type="button" class="type-pick ${k} ${d.type === k ? 'on' : ''}" data-dtype="${k}">${v}</button>`).join('');
    const preview = { id: 0, type: d.type, title: d.title || 'Tytuł ogłoszenia', price: Number(d.price) || 0, user: D.me.nick, at: D.cities[d.city], photo: it ? it.photo : null };
    return `<div class="page detail">
      ${crumbs([['Market', '#/market'], ['Nowe ogłoszenie', null]])}
      <div class="page-head"><h1>Wystaw</h1></div>
      <form class="sell-form">
        <div class="form-main">
          <div class="field"><span class="label">Typ</span><div class="type-picks">${types}</div></div>
          <div class="field"><span class="label">Przedmiot</span>
            <select data-draft="item" aria-label="Przedmiot"><option value="">wybierz z zapasu albo z katalogu…</option>
              <optgroup label="Mój zapas">${mine.map((x) => opt(x.device ? `d:${x.device}` : `c:${x.pn}`, `${x.name} · ${x.qty} szt.`)).join('')}</optgroup>
              <optgroup label="Urządzenia">${devs.map((x) => opt(`d:${x.id}`, x.name)).join('')}</optgroup>
              <optgroup label="Komponenty">${comps.map((x) => opt(`c:${x.pn}`, `${x.pn} · ${x.name}`)).join('')}</optgroup>
            </select></div>
          <div class="field"><span class="label">Tytuł</span><input data-draft="title" value="${esc(d.title)}" placeholder="np. Oddam routery TP-Link" autocomplete="off"></div>
          <div class="field"><span class="label">Opis</span><textarea data-draft="desc" rows="4" placeholder="stan, co działa, odbiór lub wysyłka">${esc(d.desc)}</textarea></div>
          ${d.type === 'sell' ? `<div class="field"><span class="label">Cena</span>
            <div class="price-in"><input data-draft="price" type="number" min="0" step="1" value="${esc(d.price)}" placeholder="0"><span>zł</span></div>
            <span class="hint">${med ? `mediana sprzedaży: <b>${med[0].toLocaleString('pl-PL')} zł</b> z ${med[1]} sprzedaży <button type="button" class="mini" data-use-median="${med[0]}">użyj</button>` : 'brak mediany'}</span></div>` : ''}
          ${it && it.device ? `<div class="field"><span class="label">Usterki egzemplarza</span>
            ${d.faults.length ? `<ul class="fault-list">${d.faults.map((f, k) => `<li>${icon('close')}<span>${esc(f)}</span><button type="button" class="mini" data-dfault-del="${k}">usuń</button></li>`).join('')}</ul>` : ''}
            <div class="fault-form"><input id="dfault" placeholder="np. zbity wyświetlacz" autocomplete="off"><button type="button" class="btn ghost" data-dfault-add="1">${icon('plus')} Dodaj</button></div></div>` : ''}
          <div class="field"><span class="label">Zdjęcia</span>
            <label class="drop">${icon('image')}<span><b>Przeciągnij zdjęcia</b> albo kliknij, żeby wybrać</span><input type="file" accept="image/*" multiple hidden></label></div>
        </div>
        <aside class="form-side">
          <div class="field"><span class="label">Lokalizacja</span>
            <div class="loc-row"><select data-draft="city" aria-label="Miasto">${Object.keys(D.cities).map((c) => `<option ${c === d.city ? 'selected' : ''}>${c}</option>`).join('')}</select>
              <button type="button" class="btn ghost" data-draft-gps="1">${icon('gps')} GPS</button></div>
            ${mapFrame(D.cities[d.city], d.type)}</div>
          <div class="field"><span class="label">Podgląd</span>${listingMini(preview)}</div>
          <button class="btn wide big" type="submit">${icon('check')} Opublikuj ogłoszenie</button>
        </aside>
      </form></div>`;
  }
  function soldModal(l) {
    const people = [...new Set([...(CT.messages[l.id] || []).flatMap((m) => [m.from, m.to]), ...Object.keys(CT.users)])].filter((u) => u !== D.me.nick);
    return `<div class="modal-back"><form class="modal sold-form" data-listing="${l.id}">
      <span class="kicker">${l.type === 'give' ? 'Oddane' : 'Sprzedane'}</span><h2>${esc(l.title)}</h2>
      ${l.type === 'give' ? '' : `<div class="field"><span class="label">Cena sprzedaży</span><div class="price-in"><input id="sold-price" type="number" min="0" step="1" value="${l.price || ''}" required><span>zł</span></div></div>`}
      <div class="field"><span class="label">${l.type === 'give' ? 'Komu' : 'Kupujący'}</span>
        <select id="sold-buyer">${people.map((u) => `<option>${esc(u)}</option>`).join('')}</select></div>
      <div class="actions two"><button class="btn" type="submit">${icon('check')} Zatwierdź</button><button class="btn ghost" type="button" data-modal-close="1">Anuluj</button></div>
    </form></div>`;
  }

  // ---------- dodawanie i edycja instrukcji ----------

  function instrDraft(id) {
    const i = id && D.instructions.find((x) => x.id === Number(id));
    if (i) return { from: id, title: i.title, body: CT.instructions[i.id].body, parts: i.parts.map((pn) => ({ pn, qty: CT.instructions[i.id].qty[pn] || 1 })) };
    return { from: '', title: '', body: '## Co potrzebujesz\n- \n\n## Kroki\n1. ', parts: [] };
  }
  function instructionFormView(id) {
    id = id || '';
    if (!state.idraft || state.idraft.from !== id) state.idraft = instrDraft(id);
    const d = state.idraft;
    const comps = Object.values(DT.components).sort((a, b) => a.pn.localeCompare(b.pn));
    const parts = d.parts
      .map((p, k) => `<div class="part-edit"><span class="pn">${esc(p.pn)}</span><span class="nm">${esc((DT.components[p.pn] || {}).name || '')}</span>
        <div class="stepper small"><button type="button" data-ipart-qty="${k}:-1">−</button><b>${p.qty}</b><button type="button" data-ipart-qty="${k}:1">+</button></div>
        <button type="button" class="mini" data-ipart-del="${k}">usuń</button></div>`)
      .join('');
    return `<div class="page detail">
      ${crumbs([['Crafting', '#/crafting'], [id ? 'Edycja instrukcji' : 'Nowa instrukcja', null]])}
      <div class="page-head"><h1>${id ? 'Edytuj instrukcję' : 'Nowa instrukcja'}</h1></div>
      <form class="instr-form">
        <div class="field"><span class="label">Tytuł</span><input data-idraft="title" value="${esc(d.title)}" placeholder="np. Migacz LED na NE555" autocomplete="off"></div>
        <div class="field"><span class="label">Potrzebne części</span>
          ${parts ? `<div class="parts-edit">${parts}</div>` : ''}
          <div class="fault-form"><select id="ipart" aria-label="Komponent"><option value="">dodaj komponent z katalogu…</option>${comps.map((c) => `<option value="${esc(c.pn)}">${esc(c.pn)} · ${esc(c.name)}</option>`).join('')}</select>
            <button type="button" class="btn ghost" data-ipart-add="1">${icon('plus')} Dodaj</button></div></div>
        <div class="md-edit">
          <div class="field"><span class="label">Treść · Markdown</span><textarea data-idraft="body" rows="18" spellcheck="false">${esc(d.body)}</textarea></div>
          <div class="field"><span class="label">Podgląd</span><article class="md" id="md-preview">${markdown(d.body)}</article></div>
        </div>
        <div class="field"><span class="label">Zdjęcia</span>
          <label class="drop">${icon('image')}<span><b>Przeciągnij zdjęcia</b> albo kliknij, żeby wybrać</span><input type="file" accept="image/*" multiple hidden></label></div>
        <div class="form-foot"><a class="btn ghost" href="${id ? instrHref(id) : '#/crafting'}">Anuluj</a><button class="btn big" type="submit">${icon('check')} ${id ? 'Zapisz zmiany' : 'Opublikuj instrukcję'}</button></div>
      </form></div>`;
  }

  // ---------- nowy wątek ----------

  function newThreadView() {
    return `<div class="page detail">
      ${crumbs([['Forum', '#/forum'], ['Nowy wątek', null]])}
      <div class="page-head"><h1>Nowy wątek</h1></div>
      <form class="instr-form thread-form">
        <div class="field"><span class="label">Tytuł</span><input id="nt-title" placeholder="np. Jak bezpiecznie wylutować układy QFN?" autocomplete="off"></div>
        <div class="field"><span class="label">Pierwszy post</span><textarea id="nt-body" rows="10" placeholder="Opisz, z czym walczysz albo czym chcesz się podzielić."></textarea></div>
        <div class="form-foot"><a class="btn ghost" href="#/forum">Anuluj</a><button class="btn big" type="submit">${icon('send')} Utwórz wątek</button></div>
      </form></div>`;
  }

  // ---------- dodawanie i edycja w katalogu ----------

  function catDraft(kind, ref) {
    if (kind === 'urzadzenie') {
      const d = ref && DT.devices[ref];
      return { kind, from: ref || '', manufacturer: d ? d.manufacturer : '', model: d ? d.model : '', category: d ? d.category || '' : '', description: d ? d.description || '' : '',
        doc: d ? d.doc || '' : '', tradeNames: d ? d.tradeNames.join(', ') : '', eans: d ? d.eans.join(', ') : '', parts: d ? d.components.map((c) => ({ pn: c.pn, qty: c.qty })) : [] };
    }
    const c = ref && DT.components[ref];
    return { kind, from: ref || '', pn: c ? c.pn : '', name: c ? c.name : '', maker: c ? c.maker || '' : '', category: c ? c.category || '' : '', description: c ? c.description || '' : '', doc: c ? c.doc || '' : '', ads: c ? c.ads || '' : '' };
  }
  function catalogFormView(kind) {
    kind = kind === 'urzadzenie' ? 'urzadzenie' : 'komponent';
    const ref = routeParam(2);
    if (!state.cdraft || state.cdraft.kind !== kind || state.cdraft.from !== ref) state.cdraft = catDraft(kind, ref);
    const d = state.cdraft;
    const isDev = kind === 'urzadzenie';
    const cats = [...new Set((isDev ? Object.values(DT.devices) : Object.values(DT.components)).map((x) => x.category).filter(Boolean))].sort();
    const inp = (key, label, ph, extra = '') => `<div class="field"><span class="label">${label}</span><input data-cdraft="${key}" value="${esc(d[key])}" placeholder="${ph}" autocomplete="off" ${extra}></div>`;
    const comps = Object.values(DT.components).sort((a, b) => a.pn.localeCompare(b.pn));
    const parts = isDev
      ? `<div class="field"><span class="label">Co jest w środku</span>
          ${d.parts.length ? `<div class="parts-edit">${d.parts.map((p, k) => `<div class="part-edit"><span class="pn">${esc(p.pn)}</span><span class="nm">${esc((DT.components[p.pn] || {}).name || '')}</span>
            <div class="stepper small"><button type="button" data-cpart-qty="${k}:-1">−</button><b>${p.qty}</b><button type="button" data-cpart-qty="${k}:1">+</button></div>
            <button type="button" class="mini" data-cpart-del="${k}">usuń</button></div>`).join('')}</div>` : ''}
          <div class="fault-form"><select id="cpart" aria-label="Komponent"><option value="">dodaj komponent z katalogu…</option>${comps.map((c) => `<option value="${esc(c.pn)}">${esc(c.pn)} · ${esc(c.name)}</option>`).join('')}</select>
            <button type="button" class="btn ghost" data-cpart-add="1">${icon('plus')} Dodaj</button></div></div>`
      : '';
    const back = ref ? (isDev ? devHref(ref) : compHref(ref)) : '#/katalog';
    return `<div class="page detail">
      ${crumbs([['Katalog', '#/katalog'], [isDev ? 'Urządzenia' : 'Komponenty', '#/katalog'], [ref ? 'Edycja' : 'Nowy wpis', null]])}
      <div class="page-head"><h1>${ref ? 'Edytuj' : 'Dodaj'} ${isDev ? 'urządzenie' : 'komponent'}</h1></div>
      <form class="edit-form cat-form">
        <div class="form-main">
          ${isDev
            ? `<div class="two-col">${inp('manufacturer', 'Producent', 'np. TP-Link')}${inp('model', 'Model', 'np. TL-WR841N v9')}</div>`
            : `<div class="two-col">${inp('pn', 'Oznaczenie', 'np. NE555', 'class="mono"')}${inp('maker', 'Producent', 'np. Texas Instruments')}</div>${inp('name', 'Nazwa', 'np. Timer 555')}`}
          <div class="field"><span class="label">Kategoria</span><input data-cdraft="category" value="${esc(d.category)}" list="cat-list" placeholder="wybierz albo wpisz" autocomplete="off">
            <datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div class="field"><span class="label">Opis</span><textarea data-cdraft="description" rows="4" placeholder="do czego służy, w czym występuje">${esc(d.description)}</textarea></div>
          ${isDev ? `<div class="two-col">${inp('tradeNames', 'Nazwy handlowe', 'po przecinku')}${inp('eans', 'Kody EAN', 'po przecinku')}</div>` : ''}
          ${parts}
        </div>
        <aside class="form-side">
          ${inp('doc', 'Dokumentacja producenta', 'https://…', 'type="url"')}
          ${isDev ? '' : inp('ads', 'AllDatasheet', 'https://www.alldatasheet.com/…', 'type="url"')}
          <div class="field"><span class="label">Zdjęcie</span>
            <label class="drop">${icon('image')}<span><b>Przeciągnij zdjęcie</b> albo kliknij</span><input type="file" accept="image/*" hidden></label>
            <div class="two-col"><input placeholder="autor zdjęcia" aria-label="Autor zdjęcia"><input placeholder="licencja, np. CC BY-SA 4.0" aria-label="Licencja"></div></div>
          <div class="form-foot"><a class="btn ghost" href="${back}">Anuluj</a><button class="btn big" type="submit">${icon('check')} Zapisz</button></div>
        </aside>
      </form></div>`;
  }

  // ---------- powiadomienia ----------

  const NOTIF_ICON = { message: 'message', price: 'tag', listing: 'market' };
  function notifHref(n) {
    if (n.type === 'message') return `#/rozmowy/${n.listing_id}/${encodeURIComponent(n.with_username)}`;
    if (n.type === 'listing') return listingHref(n.listing_id);
    if (n.item_type === 'device') return devHref(n.item_id);
    const c = Object.values(DT.components).find((x) => x.id === n.item_id);
    return c ? compHref(c.pn) : '#/katalog';
  }
  function renderNotifs() {
    const list = CT.notifications;
    $('#notif-count').textContent = list.filter((n) => !n.seen).length || '';
    $('#notif-pop').innerHTML = `<div class="np-head"><span class="kicker">Powiadomienia</span><span class="muted small">${list.length}</span></div>
      ${list.length ? list.map((n) => `<a class="np-item ${n.type} ${n.seen ? '' : 'new'}" href="${notifHref(n)}">${icon(NOTIF_ICON[n.type] || 'bell')}
        <span><b>${esc(n.title)}</b><span>${esc(n.body)}</span><small>${dateLabel(n.created_at.replace('T', ' ').slice(0, 16))}</small></span></a>`).join('')
      : '<p class="muted">Nic nowego.</p>'}`;
  }

  // ---------- ustawienia, pobrane dane, wybór użytkownika ----------

  // Rozmiary paczek zmierzone na /api/sync/catalog i /api/sync/instructions serwera deweloperskiego.
  const PACKS = { catalog: { kb: 122, photosKb: 1306 }, instructions: { kb: 9 } };
  const kb = (n) => (n >= 1024 ? `${(n / 1024).toFixed(1).replace('.', ',')} MB` : `${n} KB`);
  function settingsView() {
    const o = state.offline;
    const allInstr = o.instr.size === D.instructions.length;
    const instrRows = D.instructions
      .map((i) => `<label class="check-row"><input type="checkbox" data-off-instr="${i.id}" ${o.instr.has(i.id) ? 'checked' : ''}><span>${esc(i.title)}</span><small>${esc(i.author)}</small></label>`)
      .join('');
    return `<div class="page detail">
      <div class="page-head"><h1>Ustawienia</h1></div>
      <div class="settings">
        <section class="set-card">
          <div class="section-title"><h3>Serwer</h3><span class="line"></span></div>
          <div class="srv"><span class="dot"></span><b>${esc(D.server.name)}</b><span class="muted">wersja ${esc(D.server.version)}</span></div>
          <div class="fault-form"><input id="srv-addr" value="${esc(D.server.host)}" aria-label="Adres serwera" autocomplete="off"><button class="btn" type="button" data-srv-connect="1">${icon('server')} Połącz</button></div>
        </section>
        <section class="set-card">
          <div class="section-title"><h3>Użytkownik</h3><span class="line"></span></div>
          ${userCard(D.me.nick)}
          <a class="btn ghost" href="#/uzytkownik">${icon('swap')} Zmień użytkownika</a>
        </section>
        ${paletteCard()}
        <section class="set-card wide">
          <div class="section-title"><h3>Pobrane dane</h3><span class="line"></span></div>
          <div class="packs">
            <div class="pack ${o.catalog ? 'have' : ''}">
              <div class="pack-top">${icon('catalog')}<div><b>Baza komponentów i urządzeń</b><small>${D.stats.components} komponentów · ${D.stats.devices} urządzeń · ${kb(PACKS.catalog.kb + (o.photos ? PACKS.catalog.photosKb : 0))}</small></div></div>
              <div class="pack-state">${o.catalog ? `${icon('check')} pobrane ${o.catalog}` : 'nie pobrano'}</div>
              <label class="check-row"><input type="checkbox" data-off-photos="1" ${o.photos ? 'checked' : ''}><span>Pobierz też zdjęcia</span><small>+${kb(PACKS.catalog.photosKb)}</small></label>
              <div class="actions ${o.catalog ? 'two' : 'one'}">${o.catalog
                ? `<button class="btn" data-off-catalog="update">${icon('refresh')} Aktualizuj</button><button class="btn ghost" data-off-catalog="delete">${icon('trash')} Usuń</button>`
                : `<button class="btn" data-off-catalog="get">${icon('download')} Pobierz</button>`}</div>
            </div>
            <div class="pack ${o.instr.size ? 'have' : ''}">
              <div class="pack-top">${icon('crafting')}<div><b>Instrukcje</b><small>${o.instr.size}/${D.instructions.length} pobranych · całość ${kb(PACKS.instructions.kb)}</small></div></div>
              <label class="check-row all"><input type="checkbox" data-off-all="1" ${allInstr ? 'checked' : ''}><span>Wszystkie instrukcje</span></label>
              <div class="instr-checks">${instrRows}</div>
            </div>
          </div>
        </section>
      </div></div>`;
  }
  function userPickView() {
    const rows = ranking()
      .map(([n, p]) => `<button class="pick ${n === D.me.nick ? 'on' : ''}" data-pick-user="${esc(n)}"><span class="ava">${esc(n[0].toUpperCase())}</span><span><b>${esc(n)}</b><small>Poziom ${levelOf(n)} · ${p} pkt</small></span>${n === D.me.nick ? icon('check') : ''}</button>`)
      .join('');
    return `<div class="page detail">
      ${crumbs([['Ustawienia', '#/ustawienia'], ['Użytkownik', null]])}
      <div class="page-head"><h1>Kto pracuje?</h1><span class="grow"></span><span class="muted">${esc(D.server.name)} · ${esc(D.server.host)}</span></div>
      <div class="d-cols">
        <section><div class="section-title"><h3>Użytkownicy serwera</h3><span class="line"></span></div><div class="picks">${rows}</div></section>
        <aside class="d-side">
          <div class="section-title"><h3>Nowy użytkownik</h3><span class="line"></span></div>
          <form class="instr-form new-user">
            <div class="field"><span class="label">Nick</span><input id="nu-nick" placeholder="np. lutownik_z_piwnicy" autocomplete="off"></div>
            <div class="field"><span class="label">E-mail</span><input id="nu-mail" type="email" placeholder="adres@domena.pl" autocomplete="off"></div>
            <button class="btn big" type="submit">${icon('plus')} Utwórz i wybierz</button>
          </form>
        </aside>
      </div></div>`;
  }
  function setMe(nick) {
    if (!(nick in CT.users)) CT.users[nick] = 0;
    D.me.nick = nick;
    D.me.name = nick === 'mrrooby' ? 'Bartosz Faruga' : nick;
    $('#me-avatar').textContent = D.me.name[0].toUpperCase();
    $('#me-name').textContent = D.me.name;
    $('#me-nick').textContent = '@' + nick;
    $('#me-rank').textContent = `Poziom ${levelOf(nick)} · ${CT.users[nick]} pkt`;
  }

  // ---------- skaner (Kaczka AI + VLM) ----------

  function scanView() {
    const s = state.scan;
    const modes = [['pcb', 'chip', 'Płytka PCB', 'komponenty na płytce, z ramkami na zdjęciu'], ['device', 'device', 'Całe urządzenie', 'producent i model, znane części w środku']]
      .map(([k, ic, t, sub]) => `<button class="mode ${s.mode === k ? 'on' : ''}" data-scan-mode="${k}">${icon(ic)}<span><b>${t}</b><small>${sub}</small></span></button>`)
      .join('');
    return `<div class="page detail">
      <div class="page-head"><h1>Skanuj</h1></div>
      <div class="scan">
        <section class="scan-main">
          <div class="modes">${modes}</div>
          <label class="shot ${s.photo ? 'has' : ''}">
            ${s.photo ? `<img src="${s.photo}" alt="Zdjęcie do skanu">` : `<span class="shot-empty">${icon('camera')}<b>Zrób zdjęcie albo wybierz z dysku</b><small>JPG lub PNG, do 10 MB</small></span>`}
            <input type="file" accept="image/*" capture="environment" id="scan-file" hidden></label>
          <div class="actions two">
            <label class="btn ghost" for="scan-file">${icon('image')} ${s.photo ? 'Inne zdjęcie' : 'Wybierz zdjęcie'}</label>
            <button class="btn" data-scan-go="1" ${s.photo ? '' : 'disabled'}>${icon('scan')} Skanuj ${s.mode === 'pcb' ? 'płytkę' : 'urządzenie'}</button>
          </div>
        </section>
        <aside class="d-side">
          <div class="section-title"><h3>Historia skanów</h3><span class="line"></span></div>
          ${s.history.length ? s.history.map((h) => `<div class="mini-listing"><img class="thumb" src="${h.photo}" alt=""><span class="t"><b>${h.mode === 'pcb' ? 'Płytka PCB' : 'Urządzenie'}</b><small>${dateLabel(h.at)}</small></span></div>`).join('')
            : '<p class="muted">Brak skanów.</p>'}
        </aside>
      </div></div>`;
  }

  // ---------- paleta ----------

  // Gotowe palety są w palette.css; tutaj wybór i własne poprawki, zapamiętane w przeglądarce.
  const PALETTE_SLOTS = [['--c-bg', 'Tło'], ['--c-panel', 'Karty'], ['--c-deep', 'Linie'], ['--c-primary', 'Akcje'],
    ['--c-text', 'Tekst'], ['--c-good', 'Mam'], ['--c-alert', 'Braki'], ['--c-info', 'Treść']];
  const PALETTES = [['nostromo', 'Nostromo'], ['halloween', 'Halloween Glow']];
  const root = document.documentElement;
  function readPal() {
    try { return JSON.parse(localStorage.getItem('palette') || '{}'); } catch { return {}; }
  }
  function loadPalette() {
    const p = readPal();
    if (p.preset && p.preset !== 'nostromo') root.dataset.palette = p.preset; else delete root.dataset.palette;
    PALETTE_SLOTS.forEach(([k]) => root.style.removeProperty(k));
    Object.entries(p.custom || {}).forEach(([k, val]) => root.style.setProperty(k, val));
  }
  const paletteNow = (k) => getComputedStyle(root).getPropertyValue(k).trim();
  function savePal(p) { localStorage.setItem('palette', JSON.stringify(p)); loadPalette(); }
  function setPalette(k, val) { const p = readPal(); p.custom = { ...(p.custom || {}), [k]: val }; savePal(p); }
  function paletteCard() {
    const cur = readPal().preset || 'nostromo';
    return `<section class="set-card wide">
      <div class="section-title"><h3>Paleta</h3><span class="line"></span></div>
      <div class="presets">${PALETTES.map(([k, label]) => `<button class="btn ghost ${cur === k ? 'on' : ''}" data-pal-preset="${k}">${label}</button>`).join('')}</div>
      <div class="swatches">${PALETTE_SLOTS.map(([k, label]) => `<label class="swatch"><input type="color" data-palette="${k}" value="${paletteNow(k)}"><span><b>${label}</b><small>${paletteNow(k).toUpperCase()}</small></span></label>`).join('')}</div>
      <div class="pal-row"><input id="pal-paste" placeholder="${PALETTE_SLOTS.map(([k]) => paletteNow(k).toUpperCase()).join(' ')}" autocomplete="off" aria-label="Osiem kolorów"><button class="btn" data-pal-paste="1">Wklej</button></div>
    </section>`;
  }

  function chartPanels(key, kind, item, listingIds) {
    const C = window.BIMITY_CHARTS;
    const realListings = D.listings.filter((l) => listingIds.includes(l.id));
    return `<div class="charts">
      ${C.availability({ key, kind, item, realListings, cities: D.cities, where: state.where, radius: state.radius })}
      ${C.prices({ key, kind, item, period: state.period })}</div>`;
  }

  function notFound() {
    return `<div class="page"><div class="page-head"><h1>Nie znaleziono</h1></div><p class="muted">Nie ma takiego wpisu. <a href="#/katalog">Wróć do katalogu</a>.</p></div>`;
  }

  const VIEWS = { '': home, market, inventory, crafting, katalog, forum, urzadzenie: deviceView, komponent: componentView,
    ogloszenie: listingView, instrukcja: instructionView, watek: threadView, profil: profileView, ranking: rankingView, zapas: inventoryItemView, rozmowy: chatsView, wystaw: sellView, 'nowa-instrukcja': instructionFormView, 'nowy-watek': newThreadView, dodaj: catalogFormView, ustawienia: settingsView, uzytkownik: userPickView, skan: scanView };
  // Okna szczegółów podświetlają zakładkę, z której pochodzą.
  const MENU_OF = { urzadzenie: 'katalog', komponent: 'katalog', ogloszenie: 'market', instrukcja: 'crafting', watek: 'forum', zapas: 'inventory', rozmowy: 'market', wystaw: 'market', 'nowa-instrukcja': 'crafting', 'nowy-watek': 'forum', dodaj: 'katalog', skan: 'inventory' };

  // ---------- render ----------

  function route() {
    return (location.hash.replace(/^#\/?/, '').split('/')[0] || '').toLowerCase();
  }
  function routeParam(n = 1) {
    const p = location.hash.replace(/^#\/?/, '').split('/')[n];
    return p ? decodeURIComponent(p) : '';
  }

  let timer = null;
  function render(keepFocus) {
    const r = route();
    const view = VIEWS[r] || home;
    const focused = keepFocus && document.activeElement && document.activeElement.id === 'q';
    const pos = focused ? document.activeElement.selectionStart : 0;
    $('#main').innerHTML = view(routeParam());
    const menu = MENU_OF[r] || r;
    document.querySelectorAll('.menu a').forEach((a) => a.classList.toggle('active', a.dataset.route === menu));
    $('.menu a[data-route="market"] .badge').textContent = unreadCount();
    $('.menu a[data-route="market"] .badge').hidden = !unreadCount();
    $('.nav .me').classList.toggle('active', (r === 'profil' && !routeParam()) || r === 'ranking');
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
    if (!t) {
      const card = e.target.closest('[data-href]');
      if (card) location.hash = card.dataset.href;
      return;
    }
    if (t.dataset.step) { step(Number(t.dataset.step)); clearInterval(timer); return; }
    if (t.dataset.slide) { state.slide = Number(t.dataset.slide) - 1; step(1); clearInterval(timer); return; }
    if (t.dataset.view) { state.views[route()] = t.dataset.view; render(); return; }
    if (t.dataset.kind) { state.catalog = t.dataset.kind; state.category = 'wszystkie'; render(); return; }
    if (t.dataset.cat) { state.category = t.dataset.cat; render(); return; }
    if (t.dataset.radius) { state.radius = Number(t.dataset.radius); keepScroll(); return; }
    if (t.dataset.period) { state.period = t.dataset.period; keepScroll(); return; }
    if (t.dataset.qty || t.dataset.public || t.dataset.faultDel) {
      const it = myItems().find((x) => x.id === Number(routeParam()));
      if (t.dataset.qty) it.qty = Math.max(1, it.qty + Number(t.dataset.qty));
      if (t.dataset.public) it.public = t.dataset.public === '1';
      if (t.dataset.faultDel) it.faults.splice(Number(t.dataset.faultDel), 1);
      keepScroll();
      return;
    }
    if (t.dataset.palPreset) { savePal({ preset: t.dataset.palPreset }); keepScroll(); return; }
    if (t.dataset.palPaste) {
      const hexes = ($('#pal-paste').value.match(/#?[0-9a-fA-F]{6}\b/g) || []).map((h) => (h[0] === '#' ? h : `#${h}`));
      if (hexes.length === PALETTE_SLOTS.length) { const p = readPal(); p.custom = Object.fromEntries(PALETTE_SLOTS.map(([k], i) => [k, hexes[i]])); savePal(p); keepScroll(); }
      return;
    }
    if (t.dataset.scanMode) { state.scan.mode = t.dataset.scanMode; keepScroll(); return; }
    if (t.dataset.offCatalog) {
      state.offline.catalog = t.dataset.offCatalog === 'delete' ? null : dateLabel(new Date().toISOString().slice(0, 10));
      keepScroll();
      return;
    }
    if (t.dataset.pickUser) { setMe(t.dataset.pickUser); location.hash = '#/profil'; return; }
    if (t.dataset.srvConnect) { D.server.host = $('#srv-addr').value.trim() || D.server.host; $('#server-input').value = D.server.host; keepScroll(); return; }
    if (t.dataset.cpartQty) { const [k, dq] = t.dataset.cpartQty.split(':').map(Number); const p = state.cdraft.parts[k]; p.qty = Math.max(1, p.qty + dq); keepScroll(); return; }
    if (t.dataset.cpartDel) { state.cdraft.parts.splice(Number(t.dataset.cpartDel), 1); keepScroll(); return; }
    if (t.dataset.cpartAdd) { const pn = $('#cpart').value; if (pn && !state.cdraft.parts.some((p) => p.pn === pn)) { state.cdraft.parts.push({ pn, qty: 1 }); keepScroll(); } return; }
    if (t.dataset.ipartQty) { const [k, dq] = t.dataset.ipartQty.split(':').map(Number); const p = state.idraft.parts[k]; p.qty = Math.max(1, p.qty + dq); keepScroll(); return; }
    if (t.dataset.ipartDel) { state.idraft.parts.splice(Number(t.dataset.ipartDel), 1); keepScroll(); return; }
    if (t.dataset.ipartAdd) { const pn = $('#ipart').value; if (pn && !state.idraft.parts.some((p) => p.pn === pn)) { state.idraft.parts.push({ pn, qty: 1 }); keepScroll(); } return; }
    if (t.dataset.dtype) { state.draft.type = t.dataset.dtype; keepScroll(); return; }
    if (t.dataset.useMedian) { state.draft.price = t.dataset.useMedian; keepScroll(); return; }
    if (t.dataset.dfaultDel) { state.draft.faults.splice(Number(t.dataset.dfaultDel), 1); keepScroll(); return; }
    if (t.dataset.dfaultAdd) { const v = $('#dfault').value.trim(); if (v) { state.draft.faults.push(v); keepScroll(); } return; }
    if (t.dataset.draftGps) { state.draft.city = state.where; keepScroll(); return; }
    if (t.dataset.modalOpen) { state.modal = true; keepScroll(); return; }
    if (t.dataset.modalClose) { state.modal = false; keepScroll(); return; }
    if (t.dataset.type) { state.type = t.dataset.type; state.pin = null; render(); return; }
    if (t.dataset.pin) { state.pin = Number(t.dataset.pin); keepScroll(); return; }
    if (t.dataset.chat) { state.chatWith = t.dataset.chat; keepScroll(); return; }
    if (t.dataset.focus) { const f = $('#' + t.dataset.focus); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.focus({ preventScroll: true }); return; }
    if (t.id === 'duck-btn' || t.id === 'duck-close') { toggleDuck(); return; }
    if (t.id === 'status-btn' || t.id === 'notif-btn') { const top = `${t.getBoundingClientRect().top}px`; $('#server-pop').style.top = top; $('#notif-pop').style.top = top; }
    if (t.id === 'status-btn') { $('#server-pop').classList.toggle('open'); $('#notif-pop').classList.remove('open'); return; }
    if (t.id === 'notif-btn') {
      const open = $('#notif-pop').classList.toggle('open');
      $('#server-pop').classList.remove('open');
      if (!open) { CT.notifications.forEach((n) => { n.seen = true; }); renderNotifs(); }
      return;
    }
    if (t.closest('#notif-pop')) { $('#notif-pop').classList.remove('open'); CT.notifications.forEach((n) => { n.seen = true; }); renderNotifs(); }
    if (t.id === 'server-close') { D.server.host = $('#server-input').value.trim() || D.server.host; $('#server-pop').classList.remove('open'); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.dataset.palette) { setPalette(e.target.dataset.palette, e.target.value); e.target.nextElementSibling.querySelector('small').textContent = e.target.value.toUpperCase(); return; }
    if (e.target.id === 'q') { state.q = e.target.value; render(true); }
    if (e.target.dataset.cdraft) state.cdraft[e.target.dataset.cdraft] = e.target.value;
    if (e.target.dataset.idraft) {
      state.idraft[e.target.dataset.idraft] = e.target.value;
      if (e.target.dataset.idraft === 'body') $('#md-preview').innerHTML = markdown(e.target.value);
    }
    if (e.target.dataset.draft && ['title', 'desc', 'price'].includes(e.target.dataset.draft)) state.draft[e.target.dataset.draft] = e.target.value;
  });
  // Zmiana w panelu wykresu nie przewija okna na górę.
  function keepScroll() {
    const top = $('#main').scrollTop;
    render();
    $('#main').scrollTop = top;
  }
  document.addEventListener('change', (e) => {
    if (e.target.id === 'scan-file' && e.target.files[0]) {
      const r = new FileReader();
      r.onload = () => { state.scan.photo = r.result; keepScroll(); };
      r.readAsDataURL(e.target.files[0]);
      return;
    }
    if (e.target.dataset.offPhotos) { state.offline.photos = e.target.checked; keepScroll(); return; }
    if (e.target.dataset.offAll) { state.offline.instr = new Set(e.target.checked ? D.instructions.map((i) => i.id) : []); keepScroll(); return; }
    if (e.target.dataset.offInstr) { const id = Number(e.target.dataset.offInstr); if (e.target.checked) state.offline.instr.add(id); else state.offline.instr.delete(id); keepScroll(); return; }
    if (e.target.dataset.draft === 'item') {
      state.draft.item = e.target.value;
      const it = itemOfKey(e.target.value);
      if (it && !state.draft.title) state.draft.title = it.name;
      keepScroll();
      return;
    }
    if (e.target.dataset.draft === 'city') { state.draft.city = e.target.value; keepScroll(); return; }
    if (e.target.matches('[data-where]')) { state.where = e.target.value; keepScroll(); return; }
    if (e.target.matches('[data-radius-range]')) { state.radius = [10, 25, 50, 100, 250, 600][Number(e.target.value)]; keepScroll(); return; }
    if (e.target.id === 'where') { state.where = e.target.value; render(); }
  });
  window.addEventListener('hashchange', () => { state.q = ''; state.chatWith = null; state.modal = false; render(); $('#main').scrollTop = 0; });

  // Szkic nie ma API: wiadomości i odpowiedzi dopisują się tylko w pamięci strony.
  const nowLabel = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.matches('.chat-form')) {
      e.preventDefault();
      const text = $('#chat-input').value.trim();
      if (!text) return;
      (CT.messages[f.dataset.listing] ||= []).push({ from: D.me.nick, to: f.dataset.to, body: text, at: nowLabel() });
      keepScroll();
      $('#chat-input').focus({ preventScroll: true });
    } else if (f.matches('.sell-form')) {
      e.preventDefault();
      const d = state.draft;
      const it = itemOfKey(d.item);
      if (!it || !d.title.trim() || (d.type === 'sell' && !(Number(d.price) > 0))) {
        f.classList.add('invalid');
        return;
      }
      const id = Math.max(...D.listings.map((l) => l.id)) + 1;
      D.listings.unshift({ id, device: it.device, pn: it.pn, type: d.type, title: d.title.trim(), price: d.type === 'sell' ? Number(d.price) : null, user: D.me.nick, at: D.cities[d.city], photo: it.photo, item: it.name });
      CT.listings[id] = { description: d.desc.trim() || null, trust: 0, created: new Date().toISOString().slice(0, 10), faults: it.device ? d.faults.map((text) => ({ text, pn: null })) : [] };
      CT.users[D.me.nick] += 5;
      state.draft = null;
      location.hash = listingHref(id);
    } else if (f.matches('.new-user')) {
      e.preventDefault();
      const nick = $('#nu-nick').value.trim();
      if (!/^[A-Za-z0-9_.-]{3,}$/.test(nick) || !$('#nu-mail').checkValidity() || !$('#nu-mail').value) { f.classList.add('invalid'); return; }
      setMe(nick);
      location.hash = '#/profil';
    } else if (f.matches('.cat-form')) {
      e.preventDefault();
      const d = state.cdraft;
      const list = (v) => v.split(',').map((x) => x.trim()).filter(Boolean);
      if (d.kind === 'urzadzenie') {
        if (!d.manufacturer.trim() || !d.model.trim()) { f.classList.add('invalid'); return; }
        const id = Number(d.from) || Math.max(...Object.keys(DT.devices).map(Number)) + 1;
        const old = DT.devices[id] || { photo: null, trust: 0, listings: [], holders: [], medians: {} };
        const name = d.model.startsWith(d.manufacturer) ? d.model.trim() : `${d.manufacturer.trim()} ${d.model.trim()}`;
        DT.devices[id] = { ...old, id, name, manufacturer: d.manufacturer.trim(), model: d.model.trim(), category: d.category.trim() || null, description: d.description.trim() || null,
          doc: d.doc.trim() || null, tradeNames: list(d.tradeNames), eans: list(d.eans),
          components: d.parts.map((p) => { const c = DT.components[p.pn] || {}; return { pn: p.pn, name: c.name || '', category: c.category || null, qty: p.qty }; }) };
        if (!d.from) { D.devices.push({ id, name, category: d.category.trim() || 'inne', photo: null }); CT.users[D.me.nick] += 15; }
        state.cdraft = null;
        location.hash = devHref(id);
      } else {
        const pn = d.pn.trim();
        if (!pn || !d.name.trim()) { f.classList.add('invalid'); return; }
        const old = DT.components[d.from] || { id: 0, trust: 0, devices: [], instructions: [], holders: [], listings: [], medians: {} };
        if (d.from && d.from !== pn) delete DT.components[d.from];
        DT.components[pn] = { ...old, pn, name: d.name.trim(), maker: d.maker.trim() || null, category: d.category.trim() || null, description: d.description.trim() || null, doc: d.doc.trim() || null, ads: d.ads.trim() || null };
        const row = D.components.find((x) => x.pn === (d.from || pn));
        const entry = { pn, name: d.name.trim(), maker: d.maker.trim(), category: d.category.trim() || 'inne' };
        if (row) Object.assign(row, entry); else { D.components.push(entry); CT.users[D.me.nick] += 5; }
        state.cdraft = null;
        location.hash = compHref(pn);
      }
    } else if (f.matches('.thread-form')) {
      e.preventDefault();
      const title = $('#nt-title').value.trim();
      const body = $('#nt-body').value.trim();
      if (!title || !body) { f.classList.add('invalid'); return; }
      const id = Math.max(...CT.threads.map((t) => t.id)) + 1;
      const at = nowLabel();
      CT.threads.unshift({ id, title, user: D.me.nick, created: at.slice(0, 10), posts: [{ user: D.me.nick, body, at }] });
      CT.users[D.me.nick] += 2;
      location.hash = threadHref(id);
    } else if (f.matches('.instr-form')) {
      e.preventDefault();
      const d = state.idraft;
      if (!d.title.trim() || !d.body.trim()) { f.classList.add('invalid'); return; }
      const qty = Object.fromEntries(d.parts.map((p) => [p.pn, p.qty]));
      let id = Number(d.from);
      if (id) {
        Object.assign(D.instructions.find((x) => x.id === id), { title: d.title.trim(), parts: d.parts.map((p) => p.pn) });
        Object.assign(CT.instructions[id], { body: d.body, qty });
      } else {
        id = Math.max(...D.instructions.map((x) => x.id)) + 1;
        D.instructions.push({ id, title: d.title.trim(), author: D.me.nick, parts: d.parts.map((p) => p.pn) });
        CT.instructions[id] = { created: new Date().toISOString().slice(0, 10), body: d.body, qty };
        CT.users[D.me.nick] += 20;
      }
      state.idraft = null;
      location.hash = instrHref(id);
    } else if (f.matches('.sold-form')) {
      e.preventDefault();
      const l = D.listings.find((x) => x.id === Number(f.dataset.listing));
      l.closed = { price: l.type === 'give' ? 0 : Number($('#sold-price').value), buyer: $('#sold-buyer').value };
      CT.users[D.me.nick] += 10;
      CT.users[l.closed.buyer] = (CT.users[l.closed.buyer] || 0) + 5;
      state.modal = false;
      keepScroll();
    } else if (f.matches('.fault-form')) {
      e.preventDefault();
      const text = $('#fault-text').value.trim();
      if (!text) return;
      const pn = $('#fault-pn') ? $('#fault-pn').value : '';
      myItems().find((x) => x.id === Number(routeParam())).faults.push({ text, pn: pn || null });
      keepScroll();
    } else if (f.matches('.reply')) {
      e.preventDefault();
      const text = $('#reply-input').value.trim();
      if (!text) return;
      CT.threads.find((t) => t.id === Number(f.dataset.thread)).posts.push({ user: D.me.nick, body: text, at: nowLabel() });
      keepScroll();
    }
  });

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
    const faces = [$('#duck-face'), $('#duck-stage-img')];
    faces.forEach((f) => { f.src = 'img/talk_open.png'; });
    setTimeout(() => {
      box.insertAdjacentHTML('beforeend', `<div class="msg"><span class="who">AI Kaczka</span>${esc(duckReplies[replyIdx++ % duckReplies.length])}</div>`);
      box.scrollTop = box.scrollHeight;
      faces.forEach((f) => { f.src = 'img/idle_closed.png'; });
    }, 700);
    box.scrollTop = box.scrollHeight;
  });

  // ---------- start ----------

  $('#me-avatar').textContent = D.me.name[0];
  $('#me-name').textContent = D.me.name;
  $('#me-nick').textContent = '@' + D.me.nick;
  $('#me-rank').textContent = `Poziom ${D.me.level} · ${D.me.points} pkt`;
 
  loadPalette();
  renderNotifs();
  $('#server-input').value = D.server.host;
  render();
})();
