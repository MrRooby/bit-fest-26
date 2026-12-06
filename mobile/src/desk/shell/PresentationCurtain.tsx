/**
 * Pełnoekranowe plansze prezentacyjne na widoku PC (tylko www, poza polami tekstowymi):
 *   - Klawisz `5` -> absolutnie czarny ekran (#000000)
 *   - Klawisz `4` -> czysta biel (#ffffff) -> krótsze, gładkie pojawienie się wielkiego „świadomość”
 *                    w stylu Apple -> po 3 s hiper-realistyczny wolumetryczny shader WebGL (GPU Gems 3
 *                    Volumetric Light Scattering + chmury FBM + okluzja liter + emisja z realnych zdjęć
 *                    i jasnych miejsc ekranu aplikacji) -> „świadomość” gładko znika lustrzaną animacją ->
 *                    białe tło płynnie rozpływa się w żywy ekran aplikacji!
 *   - Ponowne naciśnięcie `4` / `5` albo `Escape` natychmiast wraca do aplikacji.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

type CurtainMode = null | 'white' | 'black';

type RectBox = { x: number; y: number; w: number; h: number };

type PhotoSource = {
  rect: RectBox;
  img: HTMLImageElement | null;
  clean: boolean;
};

type BrightRect = {
  rect: RectBox;
  color: string;
  boost: number;
};

type BrightLabel = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  font: string;
  color: string;
  isHeading: boolean;
};

type HarvestedScene = {
  photos: PhotoSource[];
  canvases: { el: HTMLCanvasElement; rect: RectBox }[];
  rects: BrightRect[];
  labels: BrightLabel[];
};

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Hiper-realistyczny shader wolumetrycznego rozpraszania światła (GPU Gems 3 Ch. 13 + chmury FBM):
//  1) „Zza napisów”: światło chmurowe umieszczone wyłącznie za bryłą napisu „świadomość” i blokowane
//     przez rzeczywiste glify liter w teksturze uWordTex -> ostre snopy światła między literami!
//  2) „Z jasnych miejsc ekranu / ze zdjęć”: ekstrakcja HDR jasnych pikseli żywej aplikacji z uAppTex
//     (zdjęcia TP-Link / Tube Screamer, jasne przyciski, nagłówki, kaczka 3D) -> wolumetryczne smugi
//     rozchodzące się z samych zdjęć w głąb ekranu + rozproszenie Mie + optyczny anamorficzny poblask!
const FRAG_SRC = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uAppTex;
uniform sampler2D uWordTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uWhiteAlpha;
uniform float uRayPower;
uniform float uWordVis;
uniform vec4 uWordRect;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmClouds(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return v;
}

vec3 sampleAppHDR(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
  vec3 c = texture2D(uAppTex, uv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float metric = max(luma, peak * 0.84);
  float mask = smoothstep(0.30, 0.84, metric);
  return c * mask * (0.95 + 2.35 * mask * mask);
}

float wordBacklightSource(vec2 uv, float clouds) {
  vec2 d = (uv - uWordRect.xy) / max(uWordRect.zw, vec2(0.02));
  // Światło istnieje WYŁĄCZNIE bezpośrednio za obrysem napisu „świadomość” (zero kuli na środku!)
  vec2 q = abs(d) - vec2(0.76, 0.42);
  float boxDist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float shape = 1.0 - smoothstep(-0.18, 0.42, boxDist);
  float cloudGaps = smoothstep(0.26, 0.78, clouds);
  return shape * (0.58 + 0.72 * cloudGaps);
}

void main() {
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  float jitter = ign(gl_FragCoord.xy + fract(uTime * 13.7) * 97.0);

  // Powoli płynące warstwy chmur (efekt prawdziwego nieba / mgły świetlnej)
  vec2 cloudUv = vUv * aspect * 2.65 + vec2(uTime * 0.038, -uTime * 0.019);
  float clouds = fbmClouds(cloudUv);
  float fineClouds = fbmClouds(vUv * aspect * 6.2 - vec2(uTime * 0.055, uTime * 0.024));

  vec3 totalRays = vec3(0.0);

  if (uRayPower > 0.001) {
    // ──────────────────────────────────────────────────────────────────────────
    // 1. GOD RAYS ZZA NAPISU „świadomość” (prawdziwa okluzja liter w 84 krokach!)
    // ──────────────────────────────────────────────────────────────────────────
    if (uWordVis > 0.005) {
      // Punkt projekcji chmur lekko powyżej i za napisem, powoli dryfujący wzdłuż liter
      vec2 sunBehindWord = vec2(
        uWordRect.x + sin(uTime * 0.36) * uWordRect.z * 0.34,
        uWordRect.y - uWordRect.w * 0.52 + cos(uTime * 0.24) * 0.018
      );
      vec2 deltaW = (sunBehindWord - vUv) * 0.86 / 84.0;
      vec2 coordW = vUv + deltaW * jitter;
      float decayW = 1.0;
      float accumW = 0.0;

      for (int i = 0; i < 84; i++) {
        coordW += deltaW;
        if (coordW.x >= 0.0 && coordW.x <= 1.0 && coordW.y >= 0.0 && coordW.y <= 1.0) {
          float glyphOcc = texture2D(uWordTex, coordW).r * uWordVis;
          float cLoc = fbmClouds(coordW * aspect * 4.4 + vec2(uTime * 0.05, -uTime * 0.02));
          float src = wordBacklightSource(coordW, cLoc);
          // Litery „świadomość” fizycznie blokują promienie -> światło strzela wyłącznie spomiędzy liter!
          accumW += src * (1.0 - glyphOcc) * decayW;
        }
        decayW *= 0.974;
      }

      float shaftW = accumW / 84.0;
      vec3 warmCloudSun = mix(vec3(0.90, 0.95, 1.00), vec3(1.00, 0.96, 0.88), smoothstep(0.3, 0.75, clouds));
      totalRays += warmCloudSun * shaftW * uWordVis * 2.55;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 2. GOD RAYS Z JASNYCH MIEJSC EKRANU (zdjęcia, przyciski, nagłówki, kaczka!)
    // ──────────────────────────────────────────────────────────────────────────
    // Perspektywa pokoju: jasne zdjęcia przy krawędziach (np. biały router TP-Link i Tube Screamer
    // po lewej, pomarańczowy MARKET i +WYSTAW po prawej, napis ELEKTROŚWIADOMOŚĆ u góry, kaczka 3D)
    // rzucają snopy światła DO WNĘTRZA ekranu oraz miękką poświatę wokół własnego obrysu!
    vec2 roomFocus = vec2(0.53 + sin(uTime * 0.25) * 0.025, 0.55 + cos(uTime * 0.19) * 0.02);
    vec2 toEdge = vUv - roomFocus;

    // A) Długie wolumetryczne smugi ze zdjęć do wnętrza ekranu (56 kroków z szumem chmur)
    vec3 appInward = vec3(0.0);
    float decayIn = 1.0;
    vec2 stepIn = toEdge * 0.72 / 56.0;
    vec2 pIn = vUv + stepIn * jitter;
    for (int i = 0; i < 56; i++) {
      pIn += stepIn;
      vec3 em = sampleAppHDR(pIn);
      float wordBlock = 1.0 - texture2D(uWordTex, clamp(pIn, 0.0, 1.0)).r * uWordVis * 0.82;
      appInward += em * wordBlock * decayIn;
      decayIn *= 0.962;
    }
    appInward /= 56.0;

    // B) Rozproszenie zewnętrzne / ukośne z chmur wokół każdego zdjęcia (28 kroków w drugą stronę + skos)
    vec3 appOutward = vec3(0.0);
    float decayOut = 1.0;
    vec2 skySlant = vec2(-0.04, -0.16) + (-toEdge * 0.24);
    vec2 stepOut = skySlant / 28.0;
    vec2 pOut = vUv + stepOut * jitter;
    for (int j = 0; j < 28; j++) {
      pOut += stepOut;
      vec3 em2 = sampleAppHDR(pOut);
      appOutward += em2 * decayOut;
      decayOut *= 0.945;
    }
    appOutward /= 28.0;

    // C) Lokalna aureola Mie + prawdziwy optyczny poblask soczewki na samych zdjęciach (nie na środku!)
    vec3 mieHalo = vec3(0.0);
    for (int k = 0; k < 12; k++) {
      float fk = float(k);
      float ang = fk * 2.399963 + jitter * 0.5;
      float rad = (0.008 + fk * 0.0075);
      vec2 off = vec2(cos(ang), sin(ang)) * rad / aspect;
      mieHalo += sampleAppHDR(vUv + off) * (1.0 - fk / 14.0);
    }
    mieHalo /= 6.5;

    // Subtelny poziomy poblask soczewki (anamorphic glint) liczony wprost ze zdjęć!
    vec3 anamorphic = vec3(0.0);
    for (int m = -5; m <= 5; m++) {
      float fm = float(m);
      float dx = (fm + (jitter - 0.5) * 0.6) * 0.022;
      float w = exp(-abs(fm) * 0.52);
      vec3 sCol = sampleAppHDR(vUv + vec2(dx, 0.0));
      anamorphic += sCol * vec3(0.86, 0.95, 1.08) * w;
    }
    anamorphic /= 6.8;

    float mistMod = 0.72 + 0.56 * smoothstep(0.22, 0.82, mix(clouds, fineClouds, 0.45));
    // Lekka dyspersja chromatyczna w smugach świetlnych
    vec3 appVol = (appInward * 1.65 + appOutward * 1.05) * mistMod + mieHalo * 0.62 + anamorphic * 0.34;
    totalRays += appVol * (0.68 + 0.52 * (1.0 - uWhiteAlpha * 0.45));
  }

  vec3 lit = totalRays * uRayPower;
  // Filmowy tone-mapping (miękkie nasycenie jasności bez przepaleń)
  vec3 mappedRays = 1.0 - exp(-lit * 1.42);

  // Na białym ekranie: nieoświetlone partie chmur delikatnie nabierają srebrzysto-błękitnej głębi,
  // dzięki czemu snopy światła bijące zza „świadomość” i ze zdjęć lśnią pełną czystą bielą (#ffffff)!
  float cloudShadow = (1.0 - smoothstep(0.25, 0.85, clouds * 0.7 + fineClouds * 0.3));
  vec3 overcastSky = mix(vec3(0.88, 0.91, 0.96), vec3(0.76, 0.81, 0.90), cloudShadow);
  vec3 whiteBackdrop = mix(vec3(1.0), overcastSky, uRayPower * 0.42);
  vec3 onWhite = clamp(whiteBackdrop + mappedRays * 0.92, 0.0, 1.0);

  // Gładkie, fizycznie poprawne przejście premultiplied-alpha z bieli w żywy ekran aplikacji:
  // gdy uWhiteAlpha -> 0, tło znika w 100%, a mappedRays świecą wprost ze zdjęć żywego DOM!
  float rayAlpha = clamp(max(mappedRays.r, max(mappedRays.g, mappedRays.b)) * 0.88, 0.0, 1.0);
  float outAlpha = clamp(uWhiteAlpha + (1.0 - uWhiteAlpha) * rayAlpha, 0.0, 1.0);
  vec3 outRgb = mix(mappedRays * 0.94, onWhite, uWhiteAlpha);
  outRgb = min(outRgb, vec3(outAlpha));

  gl_FragColor = vec4(outRgb, outAlpha);
}
`;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function parseRgba(css: string): [number, number, number, number] | null {
  const m = css.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) return null;
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, m[4] !== undefined ? Number(m[4]) : 1];
}

function extractBgUrl(bgImage: string): string | null {
  if (!bgImage || bgImage === 'none') return null;
  const m = bgImage.match(/url\(["']?([^"')]+)["']?\)/i);
  return m?.[1] ?? null;
}

function isImageCorsClean(img: HTMLImageElement): boolean {
  if (!img.complete || img.naturalWidth <= 0) return false;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const cx = c.getContext('2d');
    if (!cx) return false;
    cx.drawImage(img, 0, 0, 1, 1);
    cx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, r: RectBox, sx: number, sy: number) {
  const iw = img.naturalWidth || r.w;
  const ih = img.naturalHeight || r.h;
  const scale = Math.max(r.w / iw, r.h / ih);
  const sw = r.w / scale;
  const sh = r.h / scale;
  const ox = (iw - sw) * 0.5;
  const oy = (ih - sh) * 0.5;
  ctx.drawImage(img, ox, oy, sw, sh, r.x * sx, r.y * sy, r.w * sx, r.h * sy);
}

function harvestLiveDom(vw: number, vh: number, imageCache: Map<string, HTMLImageElement>): HarvestedScene {
  const photos: PhotoSource[] = [];
  const canvases: { el: HTMLCanvasElement; rect: RectBox }[] = [];
  const rects: BrightRect[] = [];
  const labels: BrightLabel[] = [];
  const seenPhotoKey = new Set<string>();

  const registerPhoto = (url: string, r: DOMRect) => {
    const key = `${Math.round(r.left)}_${Math.round(r.top)}_${Math.round(r.width)}_${Math.round(r.height)}`;
    if (seenPhotoKey.has(key)) return;
    seenPhotoKey.add(key);
    let cached = imageCache.get(url) ?? null;
    if (!cached) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.src = url;
      imageCache.set(url, im);
      cached = im;
    }
    const clean = cached.complete && cached.naturalWidth > 0 ? isImageCorsClean(cached) : false;
    photos.push({
      rect: { x: r.left, y: r.top, w: r.width, h: r.height },
      img: cached,
      clean,
    });
  };

  const all = document.body.querySelectorAll('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (!(el instanceof HTMLElement || el instanceof SVGSVGElement)) continue;
    if (el.closest('[data-curtain-portal="1"]')) continue;

    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) continue;

    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) continue;

    if (el instanceof SVGSVGElement && r.width >= 24 && r.height >= 16) {
      const xml = new XMLSerializer().serializeToString(el);
      registerPhoto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`, r);
      continue;
    }
    if (!(el instanceof HTMLElement)) continue;

    if (el instanceof HTMLCanvasElement && r.width >= 40 && r.height >= 40) {
      canvases.push({ el, rect: { x: r.left, y: r.top, w: r.width, h: r.height } });
      continue;
    }

    if (el instanceof HTMLImageElement && (el.currentSrc || el.src) && r.width >= 24 && r.height >= 24) {
      registerPhoto(el.currentSrc || el.src, r);
      continue;
    }

    const bgUrl = extractBgUrl(st.backgroundImage);
    if (bgUrl && r.width >= 24 && r.height >= 24) {
      registerPhoto(bgUrl, r);
      continue;
    }

    // Jasne wypełnienia UI (pomarańczowe przyciski +WYSTAW, aktywna zakładka MARKET, zielone plakietki ODDAM)
    const areaFrac = (r.width * r.height) / Math.max(1, vw * vh);
    if (areaFrac < 0.28) {
      const bg = parseRgba(st.backgroundColor);
      if (bg && bg[3] > 0.25) {
        const peak = Math.max(bg[0], bg[1], bg[2]);
        const luma = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
        if (peak > 0.42 || luma > 0.34) {
          rects.push({
            rect: { x: r.left, y: r.top, w: r.width, h: r.height },
            color: st.backgroundColor,
            boost: peak > 0.72 ? 1.0 : 0.8,
          });
        }
      }
    }

    // Jasne napisy i nagłówki (ELEKTROŚWIADOMOŚĆ, MARKET, za darmo, tytuły ogłoszeń)
    if (el.childElementCount === 0) {
      const txt = (el.textContent || '').trim();
      if (txt.length > 0 && txt.length <= 72) {
        const fg = parseRgba(st.color);
        const fontSize = parseFloat(st.fontSize) || 0;
        if (fg && fg[3] > 0.3 && fontSize >= 13) {
          const peak = Math.max(fg[0], fg[1], fg[2]);
          if (peak > 0.54) {
            labels.push({
              text: txt,
              x: r.left,
              y: r.top + r.height * 0.76,
              w: r.width,
              h: r.height,
              font: `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`,
              color: st.color,
              isHeading: fontSize >= 21,
            });
          }
        }
      }
    }
  }

  return { photos, canvases, rects, labels };
}

function paintAppEmission(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vw: number,
  vh: number,
  scene: HarvestedScene,
) {
  const sx = w / Math.max(1, vw);
  const sy = h / Math.max(1, vh);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  // 1. Jasne przyciski i plakietki
  for (const b of scene.rects) {
    ctx.save();
    ctx.globalAlpha = b.boost;
    ctx.fillStyle = b.color;
    ctx.fillRect(b.rect.x * sx, b.rect.y * sy, b.rect.w * sx, b.rect.h * sy);
    ctx.restore();
  }

  // 2. Prawdziwe zdjęcia (router TP-Link, Tube Screamer, zdjęcia urządzeń/części)
  for (const p of scene.photos) {
    if (p.img && p.img.complete && p.img.naturalWidth > 0) {
      if (!p.clean) p.clean = isImageCorsClean(p.img);
      if (p.clean) {
        drawCoverImage(ctx, p.img, p.rect, sx, sy);
        continue;
      }
    }
    // Bezpieczny fallback gdyby zewnętrzne zdjęcie nie miało CORS
    const gx = (p.rect.x + p.rect.w * 0.5) * sx;
    const gy = (p.rect.y + p.rect.h * 0.5) * sy;
    const gr = Math.max(p.rect.w * sx, p.rect.h * sy) * 0.65;
    const g = ctx.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
    g.addColorStop(0, 'rgba(255, 248, 232, 0.95)');
    g.addColorStop(0.65, 'rgba(240, 212, 168, 0.72)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.rect.x * sx, p.rect.y * sy, p.rect.w * sx, p.rect.h * sy);
  }

  // 3. Żywe canvasy (kaczka 3D!)
  for (const c of scene.canvases) {
    try {
      ctx.drawImage(c.el, c.rect.x * sx, c.rect.y * sy, c.rect.w * sx, c.rect.h * sy);
    } catch {
      // ignoruj jeśli pusty
    }
  }

  // 4. Jasne nagłówki i napisy aplikacji (z lekką poświatą zza dużych napisów!)
  ctx.save();
  ctx.scale(sx, sy);
  ctx.textBaseline = 'alphabetic';
  for (const lb of scene.labels) {
    ctx.font = lb.font;
    if (lb.isHeading) {
      ctx.shadowColor = lb.color;
      ctx.shadowBlur = 14;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = lb.color;
    ctx.fillText(lb.text, lb.x, lb.y);
  }
  ctx.restore();
}

function paintWordOccluder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vw: number,
  vh: number,
  wordEl: HTMLElement | null,
  wordScale: number,
  wordY: number,
): [number, number, number, number] {
  ctx.clearRect(0, 0, w, h);
  if (!wordEl) return [0.5, 0.5, 0.32, 0.08];

  const st = window.getComputedStyle(wordEl);
  const r = wordEl.getBoundingClientRect();
  const cx = (r.left + r.width * 0.5) / Math.max(1, vw);
  const cy = (r.top + r.height * 0.5) / Math.max(1, vh);
  const halfW = Math.max(0.08, (r.width * 0.5) / Math.max(1, vw));
  const halfH = Math.max(0.03, (r.height * 0.5) / Math.max(1, vh));

  const sx = w / Math.max(1, vw);
  const sy = h / Math.max(1, vh);

  ctx.save();
  ctx.scale(sx, sy);
  ctx.translate(vw * 0.5, vh * 0.5 + wordY);
  ctx.scale(wordScale, wordScale);
  ctx.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('świadomość', 0, 0);
  ctx.restore();

  return [cx, cy, halfW, halfH];
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

type GlPipeline = {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  appTex: WebGLTexture;
  wordTex: WebGLTexture;
  uRes: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uWhiteAlpha: WebGLUniformLocation | null;
  uRayPower: WebGLUniformLocation | null;
  uWordVis: WebGLUniformLocation | null;
  uWordRect: WebGLUniformLocation | null;
};

function initWebGL(canvas: HTMLCanvasElement): GlPipeline | null {
  const gl = (canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }) ||
    canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false })) as WebGLRenderingContext | null;
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const makeTex = (unit: number) => {
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };

  const appTex = makeTex(0);
  const wordTex = makeTex(1);
  gl.uniform1i(gl.getUniformLocation(prog, 'uAppTex'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uWordTex'), 1);

  return {
    gl,
    prog,
    appTex,
    wordTex,
    uRes: gl.getUniformLocation(prog, 'uRes'),
    uTime: gl.getUniformLocation(prog, 'uTime'),
    uWhiteAlpha: gl.getUniformLocation(prog, 'uWhiteAlpha'),
    uRayPower: gl.getUniformLocation(prog, 'uRayPower'),
    uWordVis: gl.getUniformLocation(prog, 'uWordVis'),
    uWordRect: gl.getUniformLocation(prog, 'uWordRect'),
  };
}

export function PresentationCurtain() {
  const [mode, setMode] = useState<CurtainMode>(null);
  const wordRef = useRef<HTMLSpanElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === '5') {
        e.preventDefault();
        setMode((cur) => (cur === 'black' ? null : 'black'));
      } else if (e.key === '4') {
        e.preventDefault();
        setMode((cur) => (cur === 'white' ? null : 'white'));
      } else if (e.key === 'Escape') {
        setMode((cur) => (cur ? null : cur));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || mode !== 'white') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const pipe = initWebGL(canvas);
    const appCanvas = document.createElement('canvas');
    const appCtx = appCanvas.getContext('2d');
    const wordCanvas = document.createElement('canvas');
    const wordCtx = wordCanvas.getContext('2d');
    const imgCache = new Map<string, HTMLImageElement>();

    let scene = harvestLiveDom(window.innerWidth, window.innerHeight, imgCache);
    let refreshedBeforeRays = false;
    let frameCount = 0;
    let rafId = 0;
    const startTs = performance.now();

    // Harmonogram sekwencji klawisza 4 (~11.4 s):
    // 0.0 - 1.5s : czysta biel (#ffffff)
    // 1.5 - 2.9s : krótsze, gładkie wejście „świadomość” w stylu Apple
    // 4.5 - 7.0s : po 3 s od startu napisu narastają wolumetryczne promienie WebGL zza liter i ze zdjęć
    // 6.5 - 7.9s : „świadomość” gładko znika dokładnie lustrzaną animacją
    // 7.0 - 10.0s: białe tło płynnie zamienia się w świecący ekran aplikacji pod spodem
    // 8.8 - 11.4s: wolumetryczne promienie miękko gasną -> czysty ekran aplikacji
    const TOTAL_SEC = 11.4;

    const tick = (now: number) => {
      const t = (now - startTs) / 1000;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      frameCount++;

      if (!refreshedBeforeRays && t >= 3.8) {
        refreshedBeforeRays = true;
        scene = harvestLiveDom(vw, vh, imgCache);
      }

      const whiteAlpha = 1 - smoothstep(7.0, 10.0, t);

      const wordIn = easeOutCubic(clamp01((t - 1.5) / 1.4));
      const wordOut = 1 - easeOutCubic(clamp01((t - 6.5) / 1.4));
      const wordVis = t < 4.8 ? wordIn : wordOut;
      const wordBlur = (1 - wordVis) * 12;
      const wordScale = 0.965 + 0.035 * wordVis;
      const wordY = t < 4.8 ? (1 - wordVis) * 10 : -(1 - wordVis) * 8;

      const rayPower = smoothstep(4.5, 6.8, t) * (1 - smoothstep(8.8, TOTAL_SEC, t));

      if (wordRef.current) {
        wordRef.current.style.opacity = wordVis.toFixed(4);
        wordRef.current.style.transform = `scale(${wordScale.toFixed(4)}) translateY(${wordY.toFixed(2)}px)`;
        wordRef.current.style.filter = `blur(${wordBlur.toFixed(2)}px)`;
        const rim = (0.35 + 0.65 * rayPower).toFixed(3);
        const rimBlur = Math.round(22 + 38 * rayPower);
        wordRef.current.style.textShadow = `0 0 ${rimBlur}px rgba(255, 250, 238, ${rim})`;
      }

      if (pipe && appCtx && wordCtx) {
        const dpr = Math.min(1.75, window.devicePixelRatio || 1);
        const glW = Math.max(2, Math.round(vw * dpr));
        const glH = Math.max(2, Math.round(vh * dpr));
        if (canvas.width !== glW || canvas.height !== glH) {
          canvas.width = glW;
          canvas.height = glH;
        }

        const texW = Math.max(2, Math.round(vw * 0.5));
        const texH = Math.max(2, Math.round(vh * 0.5));
        const sizeChanged = appCanvas.width !== texW || appCanvas.height !== texH;
        if (sizeChanged) {
          appCanvas.width = texW;
          appCanvas.height = texH;
          wordCanvas.width = texW;
          wordCanvas.height = texH;
        }

        const { gl } = pipe;

        // Aktualizuj mapę jasnych miejsc i zdjęć aplikacji gdy promienie są aktywne
        if (sizeChanged || frameCount === 1 || (rayPower > 0.002 && frameCount % 3 === 0)) {
          paintAppEmission(appCtx, texW, texH, vw, vh, scene);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, pipe.appTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, appCanvas);
        }

        let wordRect: [number, number, number, number] = [0.5, 0.5, 0.32, 0.08];
        if (rayPower > 0.002 && wordVis > 0.005) {
          wordRect = paintWordOccluder(wordCtx, texW, texH, vw, vh, wordRef.current, wordScale, wordY);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, pipe.wordTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wordCanvas);
        } else if (frameCount === 1) {
          wordCtx.clearRect(0, 0, texW, texH);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, pipe.wordTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wordCanvas);
        }

        gl.viewport(0, 0, glW, glH);
        gl.useProgram(pipe.prog);
        gl.uniform2f(pipe.uRes, glW, glH);
        gl.uniform1f(pipe.uTime, t);
        gl.uniform1f(pipe.uWhiteAlpha, whiteAlpha);
        gl.uniform1f(pipe.uRayPower, rayPower);
        gl.uniform1f(pipe.uWordVis, wordVis);
        gl.uniform4f(pipe.uWordRect, wordRect[0], wordRect[1], wordRect[2], wordRect[3]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        // Awaryjny fallback gdyby WebGL był wyłączony sprzętowo
        canvas.style.backgroundColor = `rgba(255, 255, 255, ${whiteAlpha.toFixed(4)})`;
      }

      if (t >= TOTAL_SEC) {
        setMode(null);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode]);

  if (Platform.OS !== 'web' || typeof document === 'undefined' || !mode) return null;

  if (mode === 'black') {
    return createPortal(
      <div
        data-curtain-portal="1"
        aria-label="Czarny ekran prezentacji"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999,
          backgroundColor: '#000000',
          cursor: 'none',
        }}
      />,
      document.body,
    );
  }

  return createPortal(
    <div
      data-curtain-portal="1"
      aria-label="Biały ekran prezentacji — świadomość"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        cursor: 'none',
      }}>
      {/* Pełnoekranowy kompozytor WebGL: biała kurtyna + chmury FBM + wolumetryczne God-Rays zza liter i ze zdjęć */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />
      {/* Wielki napis „świadomość” w stylu Apple Keynote */}
      <span
        ref={wordRef}
        style={{
          position: 'relative',
          zIndex: 2,
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
          fontSize: 'clamp(76px, 14.5vw, 236px)',
          fontWeight: 600,
          letterSpacing: '-0.042em',
          lineHeight: 1,
          color: '#0e0e10',
          textShadow: '0 0 28px rgba(255, 250, 238, 0.45)',
          userSelect: 'none',
          opacity: 0,
          transform: 'scale(0.965) translateY(10px)',
          filter: 'blur(12px)',
        }}>
        świadomość
      </span>
    </div>,
    document.body,
  );
}
