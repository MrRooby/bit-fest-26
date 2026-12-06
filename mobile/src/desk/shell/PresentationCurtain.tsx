/**
 * Pełnoekranowe plansze prezentacyjne na widoku PC (tylko www, poza polami tekstowymi):
 *   - Klawisz `5` -> absolutnie czarny ekran (#000000)
 *   - Klawisz `4` -> maksymalnie biały ekran (#ffffff), na którym po 4 sekundach gładko
 *                    (w stylu prezentacji Apple Keynote) wyłania się ogromny napis „świadomość”.
 *   - Ponowne naciśnięcie `4` / `5` albo `Escape` wraca do aplikacji.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Platform } from 'react-native';

type CurtainMode = null | 'white' | 'black';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function PresentationCurtain() {
  const [mode, setMode] = useState<CurtainMode>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === '5') {
        e.preventDefault();
        setRevealed(false);
        setMode((cur) => (cur === 'black' ? null : 'black'));
      } else if (e.key === '4') {
        e.preventDefault();
        setRevealed(false);
        setMode((cur) => (cur === 'white' ? null : 'white'));
      } else if (e.key === 'Escape') {
        setRevealed(false);
        setMode((cur) => (cur ? null : cur));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (mode !== 'white') return;
    const timer = window.setTimeout(() => setRevealed(true), 4000);
    return () => window.clearTimeout(timer);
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
        backgroundColor: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        cursor: 'none',
      }}>
      <span
        style={{
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
          fontSize: 'clamp(76px, 14.5vw, 236px)',
          fontWeight: 600,
          letterSpacing: '-0.042em',
          lineHeight: 1,
          color: '#0e0e10',
          userSelect: 'none',
          opacity: revealed ? 1 : 0,
          transform: revealed ? 'scale(1) translateY(0px)' : 'scale(0.965) translateY(10px)',
          filter: revealed ? 'blur(0px)' : 'blur(12px)',
          transition:
            'opacity 2.8s cubic-bezier(0.22, 1, 0.36, 1), transform 2.8s cubic-bezier(0.22, 1, 0.36, 1), filter 2.8s cubic-bezier(0.22, 1, 0.36, 1)',
        }}>
        świadomość
      </span>
    </div>,
    document.body,
  );
}
