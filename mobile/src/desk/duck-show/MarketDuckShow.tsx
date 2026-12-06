/**
 * Ciągły, sekwencyjny pokaz wszystkich 14 animacji kaczki wyłącznie w widoku PC (Platform.OS === 'web').
 * - Zero „respienia się” i zero statycznych przerw: każdy akt płynnie wchodzi spoza kadru i schodzi poza kadr!
 * - Nagłówek „Naczelny Złomiarz” jest zablokowany na sztywno — okienko nigdy nie skacze ani się nie kurczy.
 * - Pożar + Agent Kaczka z gaśnicą CO2 działa na ekranie Crafting (/crafting).
 * - Na Markecie (/market) startuje kaczka z tabletem/mini-apką -> koszyk -> rozlana kawa FLIP -> kolejne akty!
 * - Na pozostałych zakładkach PC (Inventory, Katalog, Forum, Home) kaczka również cały czas żyje i kręci się po warsztacie.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

import { createBasketAct } from './acts/basket';
import { createCoffeeAct } from './acts/coffee';
import { createMagnifierAct, createMultimeterAct, createOscilloscopeAct } from './acts/electronics';
import { createFireAct } from './acts/fire';
import { createCapacitorAct, createFanAct, createMagnetAct } from './acts/physicsProps';
import { createBlueprintAct, createJuggleAct, createRadarAct } from './acts/playful';
import { createTabletAct } from './acts/tablet';
import { createWeldingAct } from './acts/welding';
import { preloadDuckShowSprites } from './sprites';
import type { ActId, BoxRect, DuckAct, DuckHudState, SceneLayout } from './types';

const BETWEEN_ACTS_PAUSE_SEC = 0.35;

export type DeskScreenKind = 'market' | 'crafting' | 'inventory' | 'catalog' | 'other';

export function resolveDeskScreen(pathname: string): DeskScreenKind {
  if (pathname === '/market' || pathname.startsWith('/market/')) return 'market';
  if (pathname === '/crafting' || pathname.startsWith('/crafting/')) return 'crafting';
  if (pathname === '/stock' || pathname.startsWith('/stock/') || pathname === '/scanner' || pathname.startsWith('/scanner/')) {
    return 'inventory';
  }
  if (
    pathname === '/catalog' ||
    pathname.startsWith('/catalog/') ||
    pathname.startsWith('/device/') ||
    pathname.startsWith('/component/')
  ) {
    return 'catalog';
  }
  return 'other';
}

const PLAYLISTS: Record<DeskScreenKind, readonly ActId[]> = {
  // Market: tablet z mini-apką -> koszyk -> reszta 10 nowych + spawanie (kawa WYŁĄCZNIE pod klawiszem 6!)
  market: [
    'tablet',
    'basket',
    'magnifier',
    'magnet',
    'juggle',
    'welding',
    'multimeter',
    'fan',
    'oscilloscope',
    'capacitor',
    'radar',
    'blueprint',
  ],
  // Crafting: pożar na karcie projektu + Agent Kaczka z gaśnicą na start, potem akty warsztatowe!
  crafting: [
    'fire',
    'welding',
    'blueprint',
    'oscilloscope',
    'multimeter',
    'capacitor',
    'magnifier',
    'fan',
    'magnet',
    'tablet',
    'juggle',
    'radar',
  ],
  inventory: [
    'magnet',
    'multimeter',
    'magnifier',
    'capacitor',
    'fan',
    'tablet',
    'welding',
    'oscilloscope',
    'juggle',
    'blueprint',
    'radar',
    'basket',
  ],
  catalog: [
    'magnifier',
    'blueprint',
    'tablet',
    'oscilloscope',
    'multimeter',
    'radar',
    'juggle',
    'magnet',
    'fan',
    'capacitor',
    'welding',
    'basket',
  ],
  other: [
    'tablet',
    'juggle',
    'radar',
    'blueprint',
    'basket',
    'magnifier',
    'magnet',
    'fan',
    'multimeter',
    'oscilloscope',
    'capacitor',
    'welding',
  ],
};

function createActById(id: ActId): DuckAct {
  switch (id) {
    case 'basket':
      return createBasketAct();
    case 'welding':
      return createWeldingAct();
    case 'fire':
      return createFireAct();
    case 'coffee':
      return createCoffeeAct();
    case 'tablet':
      return createTabletAct();
    case 'multimeter':
      return createMultimeterAct();
    case 'magnifier':
      return createMagnifierAct();
    case 'oscilloscope':
      return createOscilloscopeAct();
    case 'magnet':
      return createMagnetAct();
    case 'fan':
      return createFanAct();
    case 'capacitor':
      return createCapacitorAct();
    case 'radar':
      return createRadarAct();
    case 'juggle':
      return createJuggleAct();
    case 'blueprint':
      return createBlueprintAct();
  }
}

function toBoxRect(r: DOMRect): BoxRect {
  return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
}

function measureDeskLayout(screen: DeskScreenKind): SceneLayout | null {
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

  // Ścisłe, niezmienne wnętrze okienka między zablokowanym nagłówkiem a dolnym paskiem wypowiedzi!
  const hudBottom = hudEl ? hudEl.getBoundingClientRect().bottom + 2 : duckBox.top + 40;
  const sayTop = sayEl ? sayEl.getBoundingClientRect().top - 2 : duckBox.bottom - 50;
  const stageH = Math.max(80, sayTop - hudBottom);
  const duckStage: BoxRect = {
    left: duckBox.left,
    top: hudBottom,
    width: duckBox.width,
    height: stageH,
    right: duckBox.right,
    bottom: hudBottom + stageH,
  };

  if (screen === 'crafting') {
    // Na Craftingu pożar zakotwicza się na głównej karcie projektu (duck-craft-row/photo) lub pierwszej karcie CraftCard!
    const featRow = document.querySelector<HTMLElement>('[data-testid="duck-craft-row"]');
    const featPhoto = document.querySelector<HTMLElement>('[data-testid="duck-craft-photo"]');
    let topRow: BoxRect | null = null;
    let topPhoto: BoxRect | null = null;

    if (featRow) {
      const r = featRow.getBoundingClientRect();
      if (r.width > 120 && r.height > 80 && r.bottom > mainPane.top + 40 && r.top < vh - 20) {
        topRow = toBoxRect(r);
        if (featPhoto) {
          const pr = featPhoto.getBoundingClientRect();
          if (pr.width > 40 && pr.height > 40) topPhoto = toBoxRect(pr);
        }
      }
    }
    if (!topRow) {
      const cardEls = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="duck-craft-card"]'));
      for (const el of cardEls) {
        const r = el.getBoundingClientRect();
        if (r.width > 120 && r.height > 80 && r.bottom > mainPane.top + 40 && r.top < vh - 20) {
          topRow = toBoxRect(r);
          // Jeśli brak zdjęcia projektu, podpal lewą część karty projektu
          topPhoto = {
            left: r.left + 8,
            top: r.top + 8,
            width: Math.min(240, r.width * 0.55),
            height: r.height - 16,
            right: r.left + 8 + Math.min(240, r.width * 0.55),
            bottom: r.bottom - 8,
          };
          break;
        }
      }
    }

    return { vw, vh, duckBox, duckStage, mainPane, topRow, topPhoto, bottomRow: null, bottomPhoto: null };
  }

  // Market (i inne ekrany): widoczne ogłoszenia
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

const TRANSITION_HUD: DuckHudState = {
  hideIdleDuck: true,
  say: 'Kwa! Już wracam...',
};

export function MarketDuckShow({
  active,
  screen,
  onHudChange,
}: {
  active: boolean;
  screen: DeskScreenKind;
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
    const playlist = PLAYLISTS[screen];
    const acts: DuckAct[] = playlist.map(createActById);
    const manualCoffeeAct = createCoffeeAct();
    let playingManualCoffee = false;
    let actIdx = 0;
    let inTransition = true;
    let pauseLeft = 0.2;
    let rafId = 0;
    let lastTs: number | null = null;
    let lastHudSig = '';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tgt = e.target;
      if (
        tgt instanceof HTMLElement &&
        (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)
      ) {
        return;
      }
      if (e.key === '6') {
        e.preventDefault();
        const layout = measureDeskLayout('market') ?? measureDeskLayout(screen);
        if (layout) {
          playingManualCoffee = true;
          inTransition = false;
          manualCoffeeAct.reset(layout);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const emitHud = (hud: DuckHudState | null) => {
      const sig = hud
        ? `${hud.hideIdleDuck}|${hud.say ?? ''}|${hud.statusTone ?? ''}|${hud.boxOverlayText ?? ''}`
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
      const layout = playingManualCoffee ? measureDeskLayout('market') ?? measureDeskLayout(screen) : measureDeskLayout(screen);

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

          if (playingManualCoffee) {
            const res = manualCoffeeAct.step(dt, ctx, layout);
            if (res.done) {
              playingManualCoffee = false;
              inTransition = true;
              pauseLeft = BETWEEN_ACTS_PAUSE_SEC;
              emitHud(TRANSITION_HUD);
            } else {
              emitHud(res.hud);
            }
          } else if (inTransition) {
            // Ukryj statyczną kaczkę w krótkiej przerwie poza kadrem, żeby nigdy nie „respiła się” na środku!
            emitHud(TRANSITION_HUD);
            pauseLeft -= dt;
            if (pauseLeft <= 0) {
              inTransition = false;
              acts[actIdx].reset(layout);
            }
          } else {
            const res = acts[actIdx].step(dt, ctx, layout);
            if (res.done) {
              actIdx = (actIdx + 1) % acts.length;
              inTransition = true;
              pauseLeft = BETWEEN_ACTS_PAUSE_SEC;
              emitHud(TRANSITION_HUD);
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
      window.removeEventListener('keydown', onKeyDown);
      window.cancelAnimationFrame(rafId);
      hudCbRef.current(null);
    };
  }, [active, screen]);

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
