/**
 * Strona HTML z mapą Leaflet i kafelkami OpenStreetMap (jak `makeMap()` w projekcie).
 * Ta sama strona działa w WebView na Androidzie i w iframe na www. Kliknięcie
 * „Zobacz ogłoszenie” w dymku wysyła do aplikacji `{"type":"open","id":N}`.
 *
 * Tytuły ogłoszeń pochodzą od użytkowników, więc trafiają do strony tylko jako dane JSON
 * (z `<` zamienionym na `<`) i do DOM przez `textContent`, nigdy jako HTML.
 */

export type MapPoint = {
  id: number;
  lat: number;
  lng: number;
  title: string;
  /** Typ i cena, np. „sprzedam · 450 zł”. */
  subtitle: string;
};

export type MapColors = {
  bg: string;
  panel: string;
  text: string;
  accent: string;
  line: string;
};

/** Widok bez punktów: cała Polska. */
export const DEFAULT_CENTER = { lat: 52.0, lng: 19.4, zoom: 6 } as const;

const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';

/** Tylko punkty z poprawnymi współrzędnymi. */
export function validPoints(points: readonly MapPoint[]): MapPoint[] {
  return points.filter(
    (p) =>
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180 &&
      Number.isInteger(p.id),
  );
}

/** JSON bezpieczny do wstawienia w `<script>`. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Kolor CSS z palety: tylko #rgb/#rrggbb, inaczej zapasowy. */
function cssColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value) ? value : fallback;
}

export type MapLabels = { open: string; noInternet: string };

export function buildMapHtml(points: readonly MapPoint[], colors: MapColors, labels: MapLabels): string {
  const data = {
    points: validPoints(points),
    center: DEFAULT_CENTER,
    openLabel: labels.open,
    noInternet: labels.noInternet,
    accent: cssColor(colors.accent, '#ff963f'),
  };
  const bg = cssColor(colors.bg, '#13151c');
  const panel = cssColor(colors.panel, '#20232e');
  const text = cssColor(colors.text, '#e2d2b9');
  const line = cssColor(colors.line, '#554b4b');
  const accent = data.accent;

  return `<!doctype html>
<html lang="pl"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="${LEAFLET_CSS}">
<style>
html,body,#map{margin:0;height:100%;background:${bg}}
.leaflet-popup-content-wrapper,.leaflet-popup-tip{background:${panel};color:${text};border:1px solid ${line};border-radius:0}
.leaflet-popup-content{font:12px monospace;margin:10px 12px}
.leaflet-popup-content strong{display:block;margin-bottom:4px}
.leaflet-popup-content button{margin-top:8px;border:1px solid ${accent};background:transparent;color:${accent};font:bold 11px monospace;padding:6px 8px}
.leaflet-container a{color:${accent}}
.leaflet-bar a{border-radius:0!important}
#msg{position:absolute;inset:0;display:none;align-items:center;justify-content:center;color:${text};font:12px monospace;padding:16px;text-align:center}
</style>
</head><body>
<div id="map"></div><div id="msg"></div>
<script src="${LEAFLET_JS}"></script>
<script>
(function(){
var DATA=${scriptJson(data)};
function send(msg){var s=JSON.stringify(msg);
  if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s);}
  else if(window.parent&&window.parent!==window){window.parent.postMessage(s,'*');}}
if(!window.L){var m=document.getElementById('msg');m.textContent=DATA.noInternet;m.style.display='flex';return;}
var map=L.map('map',{scrollWheelZoom:false,zoomControl:true});
map.attributionControl.setPrefix(false);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
var bounds=[];
DATA.points.forEach(function(p){
  var box=document.createElement('div');
  var title=document.createElement('strong');title.textContent=p.title;box.appendChild(title);
  var sub=document.createElement('span');sub.textContent=p.subtitle;box.appendChild(sub);
  var btn=document.createElement('button');btn.type='button';btn.textContent=DATA.openLabel;
  btn.addEventListener('click',function(){send({type:'open',id:p.id});});
  box.appendChild(document.createElement('br'));box.appendChild(btn);
  L.circleMarker([p.lat,p.lng],{radius:9,color:DATA.accent,weight:2,fillColor:DATA.accent,fillOpacity:0.55})
    .addTo(map).bindPopup(box);
  bounds.push([p.lat,p.lng]);
});
if(bounds.length===1){map.setView(bounds[0],12);}
else if(bounds.length>1){map.fitBounds(bounds,{padding:[28,28],maxZoom:13});}
else{map.setView([DATA.center.lat,DATA.center.lng],DATA.center.zoom);}
send({type:'ready'});
})();
</script>
</body></html>`;
}

export type MapMessage = { type: 'open'; id: number } | { type: 'ready' };

/** Odczyt wiadomości ze strony mapy; wszystko inne jest odrzucane. */
export function parseMapMessage(raw: unknown): MapMessage | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d.type === 'ready') return { type: 'ready' };
  if (d.type === 'open' && typeof d.id === 'number' && Number.isInteger(d.id) && d.id > 0) {
    return { type: 'open', id: d.id };
  }
  return null;
}
