/**
 * Android przy edge-to-edge nie zmniejsza okna pod klawiaturę, a `Screen` używa
 * KeyboardAvoidingView tylko na iOS. Hook mierzy, ile dolnej części widoku zasłania
 * klawiatura, i zwraca tyle odstępu, żeby pole wiadomości było nad nią.
 */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, type View } from 'react-native';

export function useKeyboardInset() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const [bottom, setBottom] = useState<number | null>(null);

  const measure = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _w, height) => setBottom(y + height));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardTop(event.endCoordinates.screenY);
      measure();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [measure]);

  const inset = keyboardTop !== null && bottom !== null ? Math.max(0, bottom - keyboardTop) : 0;
  return { ref, onLayout: measure, inset };
}
