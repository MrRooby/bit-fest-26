/**
 * Sekwencyjny pokaz wszystkich 4 animacji kaczki na widoku PC Marketu (tylko www, bez ruszania mobilki!).
 * Kolejność na Markecie:
 *   1. Koszyk zakupowy (w okienku Naczelnego Złomiarza)
 *   2. Spawanie płytek PCB (w okienku Naczelnego Złomiarza)
 *   3. Pożar pierwszego ogłoszenia + Agent Kaczka z gaśnicą CO2
 *   4. Rozlana kawa FLIP 2D (1:1 NVIDIA 100× drobniejsza) + jedno zwarcie na zdjęciu dolnego ogłoszenia + ślizg na brzuchu
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

import { createBasketAct } from './acts/basket';
import { createCoffeeAct } from './acts/coffee';
import { createFireAct } from './acts/fire';
import { createWeldingAct } from './acts/welding';
import { preloadDuckShowSprites } from './sprites';
import type { BoxRect, DuckAct, DuckHudState, SceneLayout } from './types';

const IDLE_PAUSE_SEC = 1.8;

function toBoxRect(r: DOMRect): BoxRect {
  return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
}

function measureMarketLayout(): SceneLayout | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw < 1024 || vh < 480) return null;

  const boxEl = document.querySelector<HTMLElement>('[data-testid="duck-window-box"]');
  const hudEl = document.querySelector<HTMLElement>('[data-testid="duck-window-hud"]');
  const sayEl = document.querySelector<HTMLElement>('[data-testid="duck-window-say"]');
  const mainEl = document.querySelector<HTMLElement>('[data-testid="desk-main-pane"]');
  if (!boxEl || !mainEl) return null;

  const duckBox = toBoxRect(boxEl.getBoundingClientRect());
  const mainPane = toBoxRect(mainEl.getBoundingClientRect());
  if (duckBox.width < 40) return null;

  // Ścisłe wnętrze okienka między nagłówkiem „Naczelny Złomiarz” a dolnym paskiem wypowiedzi
  // (proporcja ~320×226 = 1.416:1 — dokładnie jak 170×120 = 1.417:1 w naszych demach!)
  const hudBottom = hudEl ? hudEl.getBoundingClientRect().bottom + 2 : duckBox.top + duckBox.height * 0.14;
  const sayTop = sayEl ? sayEl.getBoundingClientRect().top - 2 : duckBox.bottom - duckBox.height * 0.16;
  const stageH = Math.max(80, sayTop - hudBottom);
  const duckStage: BoxRect = {
    left: duckBox.left,
    top: hudBottom,
    width: duckBox.width,
    height: stageH,
    right: duckBox.right,
    bottom: hudBottom + stageH,
  };

  // Znajdź widoczne wiersze ogłoszeń na Markecie (górne -> pożar, dolne -> rozlana kawa + zwarcie!)
  const rowEls = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="duck-listing-row"]'));
  const visibleRows: { el: HTMLElement; rect: BoxRect }[] = [];
  for (const el of rowEls) {
    const r = el.getBoundingClientRect();
    if (r.width > 120 && r.height > 60 && r.bottom > mainPane.top + 40 && r.top < vh - 20) {
      visibleRows.push({ el, rect: toBoxRect(r) });
    }
  }

  const pickPhoto = (row: { el: HTMLElement; rect: BoxRect } | undefined): BoxRect | null => {
    if (!row) return null;
    const ph = row.el.querySelector<HTMLElement>('[data-testid="duck-listing-photo"]');
    if (!ph) return null;
    const r = ph.getBoundingClientRect();
    return r.width > 20 && r.height > 20 ? toBoxRect(r) : null;
  };

  const topEntry = visibleRows[0];
  // Dolne ogłoszenie: ostatnie w całości lub w większości widoczne na ekranie
  const bottomEntry =
    [...visibleRows].reverse().find((r) => r.rect.bottom <= vh + 12) ?? visibleRows[visibleRows.length - 1];

  return {
    vw,
    vh,
    duckBox,
    duckStage,
    mainPane,
    topRow: topEntry?.rect ?? null,
    topPhoto: pickPhoto(topEntry),
    bottomRow: bottomEntry?.rect ?? null,
    bottomPhoto: pickPhoto(bottomEntry),
  };
}

export function MarketDuckShow({
  active,
  onHudChange,
}: {
  active: boolean;
  onHudChange: (hud: DuckHudState | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCbRef = useRef(onHudChange);
  useEffect(() => {
    hudCbRef.current = onHudChange;
  }, [onHudChange]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !active) {
      hudCbRef.current(null);
      return;
    }

    preloadDuckShowSprites();
    const acts: DuckAct[] = [createBasketAct(), createWeldingAct(), createFireAct(), createCoffeeAct()];
    let actIdx = 0;
    let inPause = true;
    let pauseLeft = 1.0; // chwila spokoju po załadowaniu Marketu zanim ruszy pierwszy akt
    let rafId = 0;
    let lastTs: number | null = null;
    let lastHudSig = '';

    const emitHud = (hud: DuckHudState | null) => {
      const sig = hud
        ? `${hud.hideIdleDuck}|${hud.say ?? ''}|${hud.statusText ?? ''}|${hud.statusTone ?? ''}|${hud.boxOverlayText ?? ''}`
        : 'null';
      if (sig === lastHudSig) return;
      lastHudSig = sig;
      hudCbRef.current(hud);
    };

    const tick = (ts: number) => {
      if (lastTs === null) lastTs = ts;
      const dt = Math.min(0.033, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const canvas = canvasRef.current;
      const layout = measureMarketLayout();

      if (canvas && layout) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const tw = Math.round(layout.vw * dpr);
        const th = Math.round(layout.vh * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, layout.vw, layout.vh);

          if (inPause) {
            emitHud(null);
            pauseLeft -= dt;
            if (pauseLeft <= 0) {
              inPause = false;
              acts[actIdx].reset(layout);
            }
          } else {
            const res = acts[actIdx].step(dt, ctx, layout);
            if (res.done) {
              actIdx = (actIdx + 1) % acts.length;
              inPause = true;
              pauseLeft = IDLE_PAUSE_SEC;
              emitHud(null);
            } else {
              emitHud(res.hud);
            }
          }
        }
      } else {
        emitHud(null);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      hudCbRef.current(null);
    };
  }, [active]);

  if (Platform.OS !== 'web' || typeof document === 'undefined' || !active) return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 45,
      }}
    />,
    document.body,
  );
}
