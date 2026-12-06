/**
 * Lista rozwijana nad całą stroną (portal do <body>), przyklejona pod elementem `anchor`.
 * Dzięki temu nie chowa się pod kolejnymi sekcjami ani nie jest przycinana przez przewijane okno.
 * Klik poza listą i elementem zamyka ją; nie zabiera fokusu z pola wyszukiwania. Tylko www (widok PC).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { View } from 'react-native';

type Rect = { left: number; top: number; width: number };

export type Anchor = RefObject<ComponentRef<typeof View> | null>;

export function Floating({ anchor, open, onClose, children, minWidth = 200 }: { anchor: Anchor; open: boolean; onClose: () => void; children: ReactNode; minWidth?: number }) {
  const [rect, setRect] = useState<Rect | null>(null);
  const box = useRef<ComponentRef<typeof View>>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const el = anchor.current as unknown as HTMLElement | null;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      setRect({ left: r.left, top: r.bottom, width: r.width });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, anchor]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      const a = anchor.current as unknown as HTMLElement | null;
      const b = box.current as unknown as HTMLElement | null;
      if (a?.contains(t) || b?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, anchor, onClose]);

  if (!open || !rect || typeof document === 'undefined') return null;
  const width = Math.max(rect.width, minWidth);
  const left = Math.min(rect.left, window.innerWidth - width - 8);
  return createPortal(
    <View ref={box} style={{ position: 'fixed' as 'absolute', left, top: rect.top, width, zIndex: 1000 }}>
      {children}
    </View>,
    document.body,
  );
}
