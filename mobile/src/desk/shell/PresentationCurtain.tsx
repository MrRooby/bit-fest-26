/**
 * Pełnoekranowe plansze prezentacyjne na widoku PC (tylko www, poza polami tekstowymi):
 *   - Klawisz `5` -> absolutnie czarny ekran (#000000)
 *   - Klawisz `4` -> czysta biel (#ffffff) -> gładkie pojawienie się wielkiego „świadomość”
 *                    w stylu Apple -> „świadomość” gładko znika tą samą animacją ->
 *                    białe tło płynnie i łagodnie odsłania ekran aplikacji (zero canvasa, 120 FPS).
 *   - Ponowne naciśnięcie `4` / `5` albo `Escape` natychmiast wraca do aplikacji.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

type CurtainMode = null | 'white' | 'black';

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

export function PresentationCurtain() {
  const [mode, setMode] = useState<CurtainMode>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const wordRef = useRef<HTMLSpanElement | null>(null);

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
    const TOTAL_SEC = 8.4;

    const tick = (now: number) => {
      const t = (now - startTs) / 1000;

      // Napis „świadomość”: gładkie wejście (1.4..2.8s), chwila oddechu, lustrzane wyjście (4.8..6.2s)
      const wordIn = easeOutCubic(clamp01((t - 1.4) / 1.4));
      const wordOut = 1 - easeOutCubic(clamp01((t - 4.8) / 1.4));
      const wordVis = t < 3.8 ? wordIn : wordOut;
      const wordBlur = (1 - wordVis) * 12;
      const wordScale = 0.965 + 0.035 * wordVis;
      const wordY = t < 3.8 ? (1 - wordVis) * 10 : -(1 - wordVis) * 8;

      if (wordRef.current) {
        wordRef.current.style.opacity = wordVis.toFixed(4);
        wordRef.current.style.transform = `scale(${wordScale.toFixed(4)}) translateY(${wordY.toFixed(2)}px)`;
        wordRef.current.style.filter = wordBlur > 0.05 ? `blur(${wordBlur.toFixed(2)}px)` : 'none';
      }

      // Białe tło łagodnie rozpływa się w ekran aplikacji (5.8..8.4s)
      const whiteAlpha = 1 - smoothstep(5.8, TOTAL_SEC, t);
      if (bgRef.current) {
        bgRef.current.style.opacity = whiteAlpha.toFixed(4);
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
      <div
        ref={bgRef}
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: '#ffffff',
          opacity: 1,
          willChange: 'opacity',
        }}
      />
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
          willChange: 'transform, opacity, filter',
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
