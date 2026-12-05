/*
 * Wykresy w oknach produktów: dostępność w promieniu (radar + słupki) i ceny w okresach.
 * W bazie jest za mało ogłoszeń z lokalizacją i sprzedaży, więc prawdziwe dane są uzupełniane
 * danymi przykładowymi (deterministycznie z klucza przedmiotu). Każdy taki wykres ma etykietę
 * „dane przykładowe” na sobie.
 */
(function () {
  'use strict';

  // Kolory typów ogłoszeń: zwalidowane (dataviz validate_palette.js, tryb ciemny, tło #1b1b1b, wszystkie pary).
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
    const all = offers(key, kind, item, realListings, cities).map((o) => ({ ...o, d: km(center, o.at) }));
    const inside = all.filter((o) => o.d <= radius);
    const supply = inside.filter((o) => o.type !== 'seek');
    const seek = inside.length - supply.length;
    const segs = TYPES.filter((t) => t.key !== 'seek')
      .map((t) => ({ t, n: supply.filter((o) => o.type === t.key).length }))
      .filter((x) => x.n > 0);
    const bar = supply.length
      ? `<div class="stack">${segs.map((x) => `<span style="flex:${x.n};background:${x.t.color}" title="${x.t.label}: ${x.n}"></span>`).join('')}</div>
         <div class="stack-labels">${segs.map((x) => `<span><i style="background:${x.t.color}"></i>${x.t.label} <b>${x.n}</b></span>`).join('')}</div>`
      : '';
    const nearest = supply
      .sort((p, q) => p.d - q.d)
      .slice(0, 3)
      .map((o) => {
        const t = TYPES.find((x) => x.key === o.type);
        return `<li><i style="background:${t.color}"></i><span class="who">${esc(o.user)}</span><span class="what">${t.label}${o.price ? ` · ${o.price} zł` : ''}</span><b>${Math.max(1, Math.round(o.d))} km</b></li>`;
      })
      .join('');
    const cityOpts = Object.keys(cities).map((c) => `<option ${c === where ? 'selected' : ''}>${c}</option>`).join('');
    const idx = RADII.indexOf(radius);
    return `<section class="chart-panel">
      <header><h3>Dostępność</h3><span class="sample">przykładowe dane</span></header>
      <div class="radius">
        <label class="ctl"><select data-where aria-label="Miejsce">${cityOpts}</select></label>
        <input type="range" min="0" max="${RADII.length - 1}" step="1" value="${idx}" data-radius-range aria-label="Promień">
        <span class="radius-val">${radius} km</span>
      </div>
      <div class="hero-num"><b>${supply.length}</b><span>ofert w promieniu ${radius} km${seek ? ` · ${seek} osób szuka` : ''}</span></div>
      ${bar}
      ${nearest ? `<ul class="nearest-list">${nearest}</ul>` : '<p class="muted">W tym promieniu nikt nic nie oferuje.</p>'}
    </section>`;
  }

  // ---------- panel: ceny ----------
  function prices({ key, kind, item, period }) {
    const p = PERIODS.find((x) => x.key === period) || PERIODS[2];
    const allSales = sales(key, kind, item);
    const pts = allSales.filter((s) => s.daysAgo <= p.days);
    const prev = allSales.filter((s) => s.daysAgo > p.days && s.daysAgo <= p.days * 2);
    const med = median(pts.map((s) => s.price));
    const prevMed = median(prev.map((s) => s.price));
    const delta = med != null && prevMed ? (med - prevMed) / prevMed : null;

    // mediany w przedziałach (ok. 12 punktów na okres)
    const bins = 12;
    const step = p.days / bins;
    const series = [];
    for (let i = 0; i < bins; i++) {
      const from = p.days - i * step;
      const to = from - step;
      const v = median(pts.filter((s) => s.daysAgo <= from && s.daysAgo > to).map((s) => s.price));
      if (v != null) series.push({ d: (from + to) / 2, v });
    }
    const W = 640, H = 200, L = 8, R = 8, T = 18, B = 26;
    const vs = series.map((s) => s.v);
    const lo = vs.length ? Math.min(...vs) * 0.85 : 0;
    const hi = vs.length ? Math.max(...vs) * 1.08 : 1;
    const x = (d) => L + (1 - d / p.days) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
    let chart = '<p class="muted">Za mało sprzedaży w tym okresie.</p>';
    if (series.length >= 2) {
      const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.d).toFixed(1)},${y(s.v).toFixed(1)}`).join('');
      const area = `${line}L${x(series[series.length - 1].d).toFixed(1)},${H - B}L${x(series[0].d).toFixed(1)},${H - B}Z`;
      const last = series[series.length - 1];
      const hover = series.map((s) => `<circle cx="${x(s.d).toFixed(1)}" cy="${y(s.v).toFixed(1)}" r="10" class="hit"><title>${fmt(s.v)} · ok. ${Math.round(s.d)} dni temu</title></circle>`).join('');
      chart = `<svg class="price-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mediana ceny, ${p.label}">
        <defs><linearGradient id="pf-${hash(key)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cba6f7" stop-opacity="0.28"/><stop offset="1" stop-color="#cba6f7" stop-opacity="0"/></linearGradient></defs>
        <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="base"/>
        <path d="${area}" fill="url(#pf-${hash(key)})"/>
        <path d="${line}" class="trend"/>
        <circle cx="${x(last.d).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="5" class="end"/>
        ${hover}
        <text x="${L}" y="${H - 6}" class="tick">${p.days} dni temu</text>
        <text x="${W - R}" y="${H - 6}" class="tick" text-anchor="end">dziś</text>
      </svg>`;
    }
    const periodBtns = PERIODS.map((x2) => `<button data-period="${x2.key}" class="${x2.key === p.key ? 'on' : ''}">${x2.label}</button>`).join('');
    const vals = pts.map((s) => s.price);
    const deltaHtml = delta == null ? '' : `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(delta * 100))}%</span>`;
    const real = item.medians && item.medians.all && item.medians.all[0] != null
      ? `<p class="real-note">Z bazy: mediana ${fmt(item.medians.all[0])} z ${item.medians.all[1]} sprzedaży.</p>` : '';
    return `<section class="chart-panel">
      <header><h3>Cena</h3><span class="sample">przykładowe dane</span></header>
      <div class="tabs" role="group" aria-label="Okres">${periodBtns}</div>
      <div class="hero-num"><b>${fmt(med)}</b>${deltaHtml}<span>mediana · ${p.label}</span></div>
      ${chart}
      <div class="price-foot"><span>${pts.length} sprzedaży</span><span>${vals.length ? `${fmt(Math.min(...vals))} – ${fmt(Math.max(...vals))}` : '—'}</span></div>
      ${real}</section>`;
  }

  window.BIMITY_CHARTS = { availability, prices, TYPES };
})();
