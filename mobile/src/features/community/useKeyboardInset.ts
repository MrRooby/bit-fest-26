/**
 * Android przy edge-to-edge nie zmniejsza okna pod klawiaturę, a `Screen` używa
 * KeyboardAvoidingView tylko na iOS. Hook mierzy, ile dolnej części widoku zasłania
 * klawiatura, i zwraca tyle odstępu, żeby pole wiadomości było nad nią — bez podwójnego
 * podnoszenia, gdy systemowy `resize` już zmniejszył okno.
 */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Keyboard, Platform, useWindowDimensions, type KeyboardEvent, type ScaledSize, type View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Tolerancja (dp) dla uznania, że Android już zmniejszył okno pod klawiaturę. */
const OS_RESIZE_TOLERANCE = 24;

/**
 * Górna krawędź klawiatury w punktach ekranu. React Native na Androidzie (edge-to-edge) podaje
 * `height` bez dolnego paska nawigacji, a `screenY` z ramki okna, która nie zawsze się z tym zgadza.
 * Liczymy obie wartości i bierzemy wyższą krawędź: pole może być odrobinę wyżej, ale nigdy pod klawiaturą.
 */
export function keyboardTopFromEvent(event: KeyboardEvent, navigationBarInset: number): number {
  const { screenY, height } = event.endCoordinates;
  const fromHeight = Dimensions.get('screen').height - height - navigationBarInset;
  return Math.min(screenY, fromHeight);
}

type KeyboardState = { top: number; height: number; baseHeight: number };

export function useKeyboardInset(enabled = true) {
  const { height: windowHeight } = useWindowDimensions();
  const { bottom: navigationBarInset } = useSafeAreaInsets();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [keyboardState, setKeyboardState] = useState<KeyboardState | null>(null);
  const [bottom, setBottom] = useState<number | null>(null);
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);
  const keyboardVisibleRef = useRef(false);

  const measure = useCallback(() => {
    if (!enabled) return;
    ref.current?.measureInWindow((_x, y, _w, height) => setBottom(y + height));
  }, [enabled]);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') {
      return;
    }
    let rafId: number | null = null;
    const dimSub = Dimensions.addEventListener('change', ({ window }: { window: ScaledSize }) => {
      if (!keyboardVisibleRef.current) {
        baseWindowHeightRef.current = window.height;
      }
    });
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardVisibleRef.current = true;
      setKeyboardState({
        top: keyboardTopFromEvent(event, navigationBarInset),
        height: event.endCoordinates.height,
        baseHeight: baseWindowHeightRef.current,
      });
      // Odkładamy pomiar o klatkę, żeby `BottomBar` zdążył się odmontować i układ po resize się ustabilizował.
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardVisibleRef.current = false;
      baseWindowHeightRef.current = Dimensions.get('window').height;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setKeyboardState(null);
    });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      dimSub.remove();
      show.remove();
      hide.remove();
    };
  }, [enabled, measure, navigationBarInset]);

  let inset = 0;
  if (enabled && keyboardState !== null && bottom !== null) {
    const currentHeight = Math.min(windowHeight, Dimensions.get('window').height);
    const osShrink = Math.max(0, keyboardState.baseHeight - currentHeight);
    if (osShrink < keyboardState.height - OS_RESIZE_TOLERANCE) {
      const remaining = Math.max(0, keyboardState.height - osShrink);
      const maxInset = remaining + (osShrink === 0 ? navigationBarInset : 0);
      inset = Math.min(Math.max(0, bottom - keyboardState.top), maxInset);
    }
  }

  return { ref, onLayout: measure, inset };
}
