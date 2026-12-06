/**
 * Ile podnieść pasek pisania w czacie z Kaczką, żeby leżał tuż nad klawiaturą.
 * Przy otwartej klawiaturze dolny pasek zakładek się chowa (`BottomBar`), więc czat sięga dołu ekranu
 * i pod paskiem pisania jest tylko dolny margines `Screen fixed`. Podniesienie = pełna wysokość
 * klawiatury − ten margines + mały odstęp. Zanim przyjdzie wysokość klawiatury: połowa ekranu.
 * Bez fokusu i po schowaniu klawiatury: 0.
 */
import { useEffect, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Podniesienie, zanim znana jest wysokość klawiatury: połowa wysokości okna. */
const FALLBACK_LIFT_SHARE = 0.5;
/** Dolny margines `Screen fixed` pod paskiem pisania. */
const SCREEN_BOTTOM_PADDING = 12;
/** Odstęp między paskiem pisania a klawiaturą. */
const KEYBOARD_GAP = 8;

export function useComposeLift() {
  const { height: windowHeight } = useWindowDimensions();
  const { bottom: navigationBarInset } = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      // Na Androidzie `height` jest bez dolnego paska nawigacji, więc go doliczamy.
      setKeyboardHeight(event.endCoordinates.height + (Platform.OS === 'android' ? navigationBarInset : 0));
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      // Klawiatura schowana przyciskiem „wstecz” zostawia fokus w polu: pasek wraca na dół.
      setFocused(false);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [navigationBarInset]);

  // Tylko Android: na iOS podnosi `KeyboardAvoidingView` w `Screen`, a na webie nie ma klawiatury ekranowej.
  let lift = 0;
  if (Platform.OS === 'android' && focused) {
    lift =
      keyboardHeight > 0
        ? Math.max(0, keyboardHeight - SCREEN_BOTTOM_PADDING + KEYBOARD_GAP)
        : windowHeight * FALLBACK_LIFT_SHARE;
  }

  return {
    lift,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}
