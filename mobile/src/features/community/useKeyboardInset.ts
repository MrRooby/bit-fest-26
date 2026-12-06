/**
 * Android przy edge-to-edge nie zmniejsza okna pod klawiaturę, a `Screen` używa
 * KeyboardAvoidingView tylko na iOS. Hook mierzy, ile dolnej części widoku zasłania
 * klawiatura, i zwraca tyle odstępu, żeby pole wiadomości było nad nią.
 */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent, type View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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

export function useKeyboardInset() {
  const { bottom: navigationBarInset } = useSafeAreaInsets();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const [bottom, setBottom] = useState<number | null>(null);

  const measure = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _w, height) => setBottom(y + height));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardTop(keyboardTopFromEvent(event, navigationBarInset));
      measure();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [measure, navigationBarInset]);

  const inset = keyboardTop !== null && bottom !== null ? Math.max(0, bottom - keyboardTop) : 0;
  return { ref, onLayout: measure, inset };
}
