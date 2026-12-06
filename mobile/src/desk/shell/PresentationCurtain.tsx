/**
 * Pełnoekranowe plansze prezentacyjne na widoku PC (tylko www, poza polami tekstowymi):
 *   - Klawisz `5` -> absolutnie czarny ekran (#000000)
 *   - Klawisz `4` -> czysta biel (#ffffff) -> krótsze, gładkie pojawienie się wielkiego „świadomość”
 *                    w stylu Apple -> po 3 s potężne wolumetryczne promienie światła jak z chmur
 *                    (god rays + kinowy lens flare) bijące z aplikacji -> „świadomość” gładko znika
 *                    lustrzaną animacją -> białe tło płynnie rozpływa się w żywy ekran aplikacji!
 *   - Ponowne naciśnięcie `4` / `5` albo `Escape` natychmiast wraca do aplikacji.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

type CurtainMode = null | 'white' | 'black';

type RayDef = {
  baseAngle: number;
  width: number;
  length: number;
  speed: number;
  phase: number;
  warm: boolean;
  strength: number;
};

const RAYS: readonly RayDef[] = Array.from({ length: 18 }, (_, i) => {
  const frac = i / 18;
  return {
    baseAngle: frac * Math.PI * 2 + (i % 2 === 0 ? 0.08 : -0.05),
    width: 0.055 + ((i * 37) % 10) * 0.011,
    length: 0.78 + ((i * 53) % 10) * 0.045,
    speed: 0.32 + ((i * 19) % 7) * 0.07,
    phase: i * 1.37,
    warm: i % 3 !== 0,
    strength: 0.55 + ((i * 29) % 10) * 0.045,
  };
});

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function renderGodRaysAndLens(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  t: number,
  rayPower: number,
  whiteAlpha: number,
) {
  ctx.clearRect(0, 0, vw, vh);
  if (rayPower <= 0.002) return;

  const cx = vw * 0.5 + Math.sin(t * 0.35) * vw * 0.018;
  const cy = vh * 0.46 + Math.cos(t * 0.28) * vh * 0.012;
  const maxR = Math.hypot(vw, vh) * 0.78;

  // 1. Subtelna głębia chmur na jasnym tle (dzięki niej promienie jak z chmur widać wyraźnie już na bieli!)
  if (whiteAlpha > 0.02) {
    const cloudDepth = rayPower * whiteAlpha * 0.34;
    const vig = ctx.createRadialGradient(cx, cy, maxR * 0.14, cx, cy, maxR * 0.96);
    vig.addColorStop(0, 'rgba(255, 252, 244, 0)');
    vig.addColorStop(0.52, `rgba(218, 224, 238, ${cloudDepth * 0.55})`);
    vig.addColorStop(1, `rgba(176, 188, 212, ${cloudDepth})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, vw, vh);
  }

  // 2. Wolumetryczne promienie światła przebijające się jak przez chmury (18 miękkich wiązek)
  ctx.save();
  ctx.globalCompositeOperation = whiteAlpha > 0.55 ? 'source-over' : 'lighter';

  for (let i = 0; i < RAYS.length; i++) {
    const r = RAYS[i];
    const shimmer = 0.52 + 0.48 * Math.sin(t * r.speed + r.phase);
    const ang = r.baseAngle + Math.sin(t * 0.16 + r.phase) * 0.045;
    const halfW = r.width * (0.85 + 0.3 * shimmer);
    const len = maxR * r.length;
    const alpha = rayPower * r.strength * shimmer * (whiteAlpha > 0.5 ? 0.38 : 0.28);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    const grad = ctx.createLinearGradient(0, 0, len, 0);
    if (r.warm) {
      grad.addColorStop(0, `rgba(255, 250, 232, ${Math.min(0.95, alpha * 1.7)})`);
      grad.addColorStop(0.32, `rgba(255, 232, 182, ${alpha * 0.95})`);
      grad.addColorStop(0.7, `rgba(255, 214, 152, ${alpha * 0.34})`);
      grad.addColorStop(1, 'rgba(255, 214, 152, 0)');
    } else {
      grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.95, alpha * 1.6)})`);
      grad.addColorStop(0.35, `rgba(210, 238, 255, ${alpha * 0.85})`);
      grad.addColorStop(0.72, `rgba(175, 220, 255, ${alpha * 0.28})`);
      grad.addColorStop(1, 'rgba(175, 220, 255, 0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(len, -len * Math.tan(halfW));
    ctx.lineTo(len, len * Math.tan(halfW));
    ctx.lineTo(0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 3. Centralna, potężna łuna światła bijącego z aplikacji + chmurowa aureola
  ctx.globalCompositeOperation = 'lighter';
  const bloomR = maxR * (0.48 + 0.16 * rayPower);
  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, bloomR);
  core.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, rayPower * 0.95)})`);
  core.addColorStop(0.18, `rgba(255, 246, 222, ${rayPower * 0.68})`);
  core.addColorStop(0.45, `rgba(255, 224, 175, ${rayPower * 0.26})`);
  core.addColorStop(0.76, `rgba(180, 222, 255, ${rayPower * 0.1})`);
  core.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, bloomR, 0, Math.PI * 2);
  ctx.fill();

  // 4. Kinowy anamorficzny lens flare (pozioma smuga optyczna + pierścienie i duszki soczewki)
  const streakW = vw * (0.42 + 0.18 * rayPower);
  const streakH = Math.max(24, vh * 0.055) * (0.7 + 0.3 * rayPower);
  const sg = ctx.createLinearGradient(cx - streakW, cy, cx + streakW, cy);
  sg.addColorStop(0, 'rgba(160, 215, 255, 0)');
  sg.addColorStop(0.28, `rgba(210, 236, 255, ${rayPower * 0.24})`);
  sg.addColorStop(0.46, `rgba(255, 244, 218, ${rayPower * 0.58})`);
  sg.addColorStop(0.5, `rgba(255, 255, 255, ${rayPower * 0.9})`);
  sg.addColorStop(0.54, `rgba(255, 244, 218, ${rayPower * 0.58})`);
  sg.addColorStop(0.72, `rgba(210, 236, 255, ${rayPower * 0.24})`);
  sg.addColorStop(1, 'rgba(160, 215, 255, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(cx, cy, streakW, streakH * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtelne kręgi optyczne (bokeh/ghosts wzdłuż osi obiektywu)
  const ghosts = [
    { pos: -0.34, r: 0.055, col: '255, 218, 162', a: 0.22 },
    { pos: -0.18, r: 0.024, col: '185, 230, 255', a: 0.3 },
    { pos: 0.22, r: 0.038, col: '255, 236, 198', a: 0.26 },
    { pos: 0.42, r: 0.072, col: '175, 222, 255', a: 0.18 },
    { pos: 0.62, r: 0.03, col: '255, 210, 175', a: 0.16 },
  ];
  const axisX = vw * 0.28;
  const axisY = vh * 0.16;
  for (const g of ghosts) {
    const gx = cx + axisX * g.pos;
    const gy = cy + axisY * g.pos;
    const gr = Math.min(vw, vh) * g.r * (0.85 + 0.15 * Math.sin(t * 1.4 + g.pos * 9));
    const gg = ctx.createRadialGradient(gx, gy, gr * 0.1, gx, gy, gr);
    gg.addColorStop(0, `rgba(${g.col}, ${rayPower * g.a * 0.4})`);
    gg.addColorStop(0.72, `rgba(${g.col}, ${rayPower * g.a})`);
    gg.addColorStop(0.92, `rgba(255, 255, 255, ${rayPower * g.a * 0.85})`);
    gg.addColorStop(1, `rgba(${g.col}, 0)`);
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function PresentationCurtain() {
  const [mode, setMode] = useState<CurtainMode>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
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
    let rafId = 0;
    const startTs = performance.now();

    // Harmonogram sekwencji klawisza 4 (~11.4 s, bez ani jednego szarpnięcia):
    // 0.0 - 1.8s : czysta biel (#ffffff)
    // 1.8 - 3.4s : gładkie wejście „świadomość” (krótsza, płynna animacja Apple)
    // 4.8 - 7.4s : po 3 s od startu napisu narastają potężne promienie światła jak z chmur + lens flare
    // 6.6 - 8.2s : „świadomość” gładko znika dokładnie tą samą animacją jak się pojawiło
    // 7.2 - 10.2s: białe tło płynnie zamienia się (rozpływa) w świecący ekran aplikacji pod spodem
    // 8.6 - 11.4s: promienie i lens flare miękko gasną -> powrót do pełnej kontroli nad apką!
    const TOTAL_SEC = 11.4;

    const tick = (now: number) => {
      const t = (now - startTs) / 1000;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // 1. Przezroczystość białego tła (1.0 -> płynnie 0.0 w 7.2..10.2s!)
      const whiteAlpha = 1 - smoothstep(7.2, 10.2, t);
      if (bgRef.current) {
        bgRef.current.style.opacity = whiteAlpha.toFixed(4);
      }

      // 2. Napis „świadomość” — gładkie wejście (1.8..3.4s) i lustrzane wyjście (6.6..8.2s)
      const wordIn = easeOutCubic(clamp01((t - 1.8) / 1.6));
      const wordOut = 1 - easeOutCubic(clamp01((t - 6.6) / 1.6));
      const wordVis = t < 5.0 ? wordIn : wordOut;
      const wordBlur = (1 - wordVis) * 12;
      const wordScale = 0.965 + 0.035 * wordVis;
      const wordY = t < 5.0 ? (1 - wordVis) * 10 : -(1 - wordVis) * 8;
      if (wordRef.current) {
        wordRef.current.style.opacity = wordVis.toFixed(4);
        wordRef.current.style.transform = `scale(${wordScale.toFixed(4)}) translateY(${wordY.toFixed(2)}px)`;
        wordRef.current.style.filter = `blur(${wordBlur.toFixed(2)}px)`;
      }

      // 3. Wolumetryczne promienie światła jak z chmur + lens flare (po 3s: start 4.8s -> szczyt 7.4..8.8s -> miękki zanik 11.4s)
      const rayIn = smoothstep(4.8, 7.2, t);
      const rayOut = 1 - smoothstep(8.6, TOTAL_SEC, t);
      const rayPower = rayIn * rayOut;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const tw = Math.round(vw * dpr);
        const th = Math.round(vh * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderGodRaysAndLens(ctx, vw, vh, t, rayPower, whiteAlpha);
        }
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
      {/* Czyste białe tło płynnie rozpływające się w ekran aplikacji */}
      <div
        ref={bgRef}
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: '#ffffff',
          opacity: 1,
        }}
      />
      {/* Wolumetryczne promienie światła jak z chmur + kinowy lens flare */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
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
          textShadow: '0 0 42px rgba(255, 255, 255, 0.85)',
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

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
