/*
 * Wykresy w oknach produktów: dostępność w promieniu (radar + słupki) i ceny w okresach.
 * W bazie jest za mało ogłoszeń z lokalizacją i sprzedaży, więc prawdziwe dane są uzupełniane
 * danymi przykładowymi (deterministycznie z klucza przedmiotu). Każdy taki wykres ma etykietę
 * „dane przykładowe” na sobie.
 */
(function () {
  'use strict';

  // Kolory typów ogłoszeń: zwalidowane (dataviz validate_palette.js, tryb ciemny, tło #181825, wszystkie pary).
  const TYPES = [
    { key: 'give', label: 'oddam', color: '#27a88f' },
    { key: 'sell', label: 'sprzedam', color: '#e0702a' },
    { key: 'trade', label: 'wymienię', color: '#c75fc0' },
    { key: 'seek', label: 'szukam', color: '#4a90e2' },
  ];
  const RADII = [10, 25, 50, 100, 250, 600];
  const PERIODS = [
    { key: '7', label: '7 dni', days: 7 },
    { key: '30', label: '30 dni', days: 30 },
    { key: '90', label: '90 dni', days: 90 },
    { key: '365', label: 'rok', days: 365 },
    { key: 'all', label: 'całość', days: 730 },
  ];
  const CITY_WEIGHTS = [['Warszawa', 5], ['Kraków', 4], ['Wrocław', 3], ['Katowice', 3], ['Gdańsk', 2], ['Szczecin', 1]];
  const USERS = ['harry', 'salaan', 'awrness', 'arcy_morderca', 'samara_morgaan', 'mrrooby'];

  const DEVICE_BASE = {
    laptop: 1100, telefon: 380, router: 70, lutownica: 140, narzędzie: 420, 'komputer jednopłytkowy': 190,
    'płytka rozwojowa': 70, smartwatch: 160, 'czytnik e-book': 900, klawiatura: 260, 'efekt gitarowy': 420,
    syntezator: 260, konsola: 320, trackball: 280, mysz: 160, wzmacniacz: 180, 'wzmacniacz słuchawkowy': 220, słuchawki: 300,
  };
  const COMPONENT_BASE = {
    mikrokontroler: 14, 'moduł radiowy': 18, zasilanie: 4, wzmacniacz: 6, dioda: 0.6, czujnik: 22, pamięć: 9,
    procesor: 70, audio: 9, 'układ scalony': 6, interfejs: 7, tranzystor: 1.2,
  };

  // ---------- losowość deterministyczna ----------
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

  // ---------- geometria ----------
  const rad = (x) => (x * Math.PI) / 180;
  function km(a, b) {
    const dLat = rad(b[0] - a[0]);
    const dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return Math.atan2(y, x);
  }

  // ---------- dane ----------
  function basePrice(kind, item) {
    const all = item.medians && item.medians.all;
    if (all && all[0]) return all[0];
    const table = kind === 'device' ? DEVICE_BASE : COMPONENT_BASE;
    return table[item.category] || (kind === 'device' ? 200 : 5);
  }

  /** Ogłoszenia z lokalizacją: prawdziwe z bazy + przykładowe. */
  function offers(key, kind, item, realListings, cities) {
    const r = rng(hash('offers:' + key));
    const price = basePrice(kind, item);
    const list = realListings.map((l) => ({ ...l, real: true }));
    const n = 16 + Math.floor(r() * 14);
    const totalW = CITY_WEIGHTS.reduce((s, [, w]) => s + w, 0);
    for (let i = 0; i < n; i++) {
      let pick = r() * totalW;
      const city = CITY_WEIGHTS.find(([, w]) => (pick -= w) < 0)[0];
      const c = cities[city];
      const spread = 0.05 + r() * 0.35;
      const at = [c[0] + gauss(r) * spread * 0.6, c[1] + gauss(r) * spread];
      const t = r();
      const type = t < 0.3 ? 'give' : t < 0.65 ? 'sell' : t < 0.78 ? 'trade' : 'seek';
      list.push({
        type,
        at,
        user: USERS[Math.floor(r() * USERS.length)],
        price: type === 'sell' ? Math.max(1, Math.round(price * (0.6 + r() * 0.8))) : null,
        real: false,
      });
    }
    return list;
  }

  /** Sprzedaże z ostatnich 2 lat (przykładowe), cena w zł. */
  function sales(key, kind, item) {
    const r = rng(hash('sales:' + key));
    const base = basePrice(kind, item);
    const n = 46 + Math.floor(r() * 30);
    const trend = (r() - 0.6) * 0.5; // zmiana ceny w ciągu 2 lat
    const out = [];
    for (let i = 0; i < n; i++) {
      const daysAgo = Math.floor(Math.pow(r(), 1.25) * 730);
      const level = base * (1 + trend * (daysAgo / 730));
      const p = Math.max(base < 5 ? 0.2 : 1, level * (1 + gauss(r) * 0.16));
      out.push({ daysAgo, price: base < 5 ? Math.round(p * 10) / 10 : Math.round(p) });
    }
    return out.sort((a, b) => b.daysAgo - a.daysAgo);
  }

  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const fmt = (v) => (v == null ? '—' : `${(v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString('pl-PL')} zł`);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- panel: dostępność ----------
  function availability({ key, kind, item, realListings, cities, where, radius }) {
    const center = cities[where];
    const all = offers(key, kind, item, realListings, cities).map((o) => ({ ...o, d: km(center, o.at), b: bearing(center, o.at) }));
    const inside = all.filter((o) => o.d <= radius);
    const count = (t) => inside.filter((o) => o.type === t).length;
    const maxCount = Math.max(1, ...TYPES.map((t) => count(t.key)));

    // radar
    const S = 340, C = S / 2, R = C - 18;
    const rings = [0.25, 0.5, 0.75, 1]
      .map((f) => `<circle cx="${C}" cy="${C}" r="${R * f}" class="ring"/><text x="${C + 4}" y="${C - R * f + 13}" class="ring-label">${Math.round(radius * f)} km</text>`)
      .join('');
    const dots = inside
      .sort((a, b) => b.d - a.d)
      .map((o) => {
        const t = TYPES.find((x) => x.key === o.type);
        const x = C + Math.sin(o.b) * (o.d / radius) * R;
        const y = C - Math.cos(o.b) * (o.d / radius) * R;
        const what = `${t.label}${o.price ? ` · ${o.price} zł` : ''} · ${o.user} · ${Math.round(o.d)} km${o.real ? ' · z bazy' : ''}`;
        return `<g class="dot${o.real ? ' real' : ''}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${o.real ? 8 : 6}" fill="${t.color}"/><title>${esc(what)}</title></g>`;
      })
      .join('');
    const radar = `<svg class="radar" viewBox="0 0 ${S} ${S}" role="img" aria-label="Oferty w promieniu ${radius} km od ${esc(where)}">
      <line x1="${C}" y1="${C - R}" x2="${C}" y2="${C + R}" class="axis"/><line x1="${C - R}" y1="${C}" x2="${C + R}" y2="${C}" class="axis"/>
      ${rings}${dots}
      <circle cx="${C}" cy="${C}" r="5" class="me"/><text x="${C + 9}" y="${C + 17}" class="me-label">${esc(where)}</text>
      <text x="${C - 5}" y="14" class="ring-label">N</text></svg>`;

    const bars = TYPES.map((t) => {
      const n = count(t.key);
      return `<div class="bar-row"><span class="bl"><i style="background:${t.color}"></i>${t.label}</span>
        <span class="bt"><span class="bf" style="width:${(n / maxCount) * 100}%;background:${t.color}"></span></span><b>${n}</b></div>`;
    }).join('');
    const supply = count('give') + count('sell') + count('trade');
    const seek = count('seek');
    const cityOpts = Object.keys(cities).map((c) => `<option ${c === where ? 'selected' : ''}>${c}</option>`).join('');
    const radiusBtns = RADII.map((r) => `<button data-radius="${r}" class="${r === radius ? 'on' : ''}">${r}</button>`).join('');
    const nearest = inside.filter((o) => o.type !== 'seek').sort((a, b) => a.d - b.d)[0];

    return `<section class="chart-panel">
      <header><h3>Dostępność w okolicy</h3><span class="sample">dane przykładowe</span></header>
      <div class="chart-controls">
        <label class="ctl"><span class="label">od</span><select data-where>${cityOpts}</select></label>
        <div class="seg small" role="group" aria-label="Promień w km">${radiusBtns}<span class="unit">km</span></div>
      </div>
      <div class="avail">
        ${radar}
        <div class="avail-side">
          <div class="headline"><b>${supply}</b><span>ofert w promieniu ${radius} km</span></div>
          <div class="headline small"><b>${seek}</b><span>osób szuka</span></div>
          ${nearest ? `<div class="nearest">najbliżej: <b>${Math.max(1, Math.round(nearest.d))} km</b> · ${TYPES.find((t) => t.key === nearest.type).label}</div>` : '<div class="nearest">brak ofert w tym promieniu</div>'}
          <div class="bars">${bars}</div>
          <div class="legend"><span><i class="ring-key"></i>obwódka = ogłoszenie z bazy</span></div>
        </div>
      </div></section>`;
  }

  // ---------- panel: ceny ----------
  function prices({ key, kind, item, period }) {
    const p = PERIODS.find((x) => x.key === period) || PERIODS[2];
    const allSales = sales(key, kind, item);
    const pts = allSales.filter((s) => s.daysAgo <= p.days);
    const vals = pts.map((s) => s.price);
    const med = median(vals);
    const W = 640, H = 260, L = 56, Rr = 16, T = 16, B = 34;
    const maxV = Math.max(...allSales.map((s) => s.price)) * 1.08;
    const x = (d) => L + (1 - d / p.days) * (W - L - Rr);
    const y = (v) => T + (1 - v / maxV) * (H - T - B);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => maxV * f);
    const grid = ticks.map((v) => `<line x1="${L}" x2="${W - Rr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" class="tick" text-anchor="end">${fmt(v).replace(' zł', '')}</text>`).join('');
    const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const d = Math.round(p.days * (1 - f));
      const label = d === 0 ? 'dziś' : d < 60 ? `${d} dni temu` : `${Math.round(d / 30)} mies.`;
      return `<text x="${x(d).toFixed(1)}" y="${H - 10}" class="tick" text-anchor="middle">${label}</text>`;
    }).join('');
    // linia: mediana krocząca z 5 kolejnych sprzedaży, kropki: pojedyncze sprzedaże
    const sorted = [...pts].sort((a, b) => b.daysAgo - a.daysAgo);
    const smooth = sorted.map((s, i) => ({ d: s.daysAgo, v: median(sorted.slice(Math.max(0, i - 2), i + 3).map((q) => q.price)) }));
    const path = smooth.map((s, i) => `${i ? 'L' : 'M'}${x(s.d).toFixed(1)},${y(s.v).toFixed(1)}`).join('');
    const dots = sorted.map((s) => `<circle cx="${x(s.daysAgo).toFixed(1)}" cy="${y(s.price).toFixed(1)}" r="4" class="sale"><title>${fmt(s.price)} · ${s.daysAgo === 0 ? 'dziś' : `${s.daysAgo} dni temu`}</title></circle>`).join('');
    const medLine = med != null ? `<line x1="${L}" x2="${W - Rr}" y1="${y(med).toFixed(1)}" y2="${y(med).toFixed(1)}" class="median"/><text x="${L + 8}" y="${(y(med) - 8).toFixed(1)}" class="median-label">mediana ${fmt(med)}</text>` : '';
    const chart = pts.length
      ? `<svg class="price-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ceny sprzedaży, ${p.label}">${grid}${xt}${medLine}<path d="${path}" class="trend"/>${dots}</svg>`
      : '<p class="muted">Brak sprzedaży w tym okresie.</p>';
    const periodBtns = PERIODS.map((x2) => `<button data-period="${x2.key}" class="${x2.key === p.key ? 'on' : ''}">${x2.label}</button>`).join('');
    const tile = (label, days) => {
      const v = median(allSales.filter((s) => s.daysAgo <= days).map((s) => s.price));
      return `<div><span class="label">${label}</span><b>${fmt(v)}</b></div>`;
    };
    const real = item.medians && item.medians.all && item.medians.all[0] != null
      ? `<p class="real-note">Z bazy: mediana ${fmt(item.medians.all[0])} z ${item.medians.all[1]} sprzedaży.</p>` : '';
    return `<section class="chart-panel">
      <header><h3>Ceny</h3><span class="sample">dane przykładowe</span></header>
      <div class="chart-controls"><div class="seg small" role="group" aria-label="Okres">${periodBtns}</div></div>
      ${chart}
      <div class="price-tiles">${tile('mediana 7 dni', 7)}${tile('mediana 30 dni', 30)}${tile('mediana 90 dni', 90)}${tile('mediana rok', 365)}
        <div><span class="label">sprzedaży w okresie</span><b>${pts.length}</b></div>
        <div><span class="label">zakres w okresie</span><b>${vals.length ? `${fmt(Math.min(...vals)).replace(' zł', '')}–${fmt(Math.max(...vals))}` : '—'}</b></div></div>
      ${real}</section>`;
  }

  window.BIMITY_CHARTS = { availability, prices, TYPES };
})();
