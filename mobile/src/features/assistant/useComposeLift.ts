/**
 * Ile podnieść pasek pisania w czacie z Kaczką, żeby leżał tuż nad klawiaturą.
 * Przy otwartej klawiaturze dolny pasek zakładek się chowa (`BottomBar`), więc czat sięga dołu ekranu
 * i pod paskiem pisania jest tylko dolny margines `Screen fixed`. Na Androidzie sprawdzamy, ile
 * wysokości okna system już zabrał (`osShrink`) i podnosimy tylko o pozostałą część (0 przy `resize`).
 * Bez fokusu i po schowaniu klawiatury: 0.
 */
import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, useWindowDimensions, type ScaledSize } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Dolny margines `Screen fixed` pod paskiem pisania. */
const SCREEN_BOTTOM_PADDING = 12;
/** Odstęp między paskiem pisania a klawiaturą. */
const KEYBOARD_GAP = 8;
/** Tolerancja (dp) dla uznania, że Android już zmniejszył okno pod klawiaturę. */
const OS_RESIZE_TOLERANCE = 24;

type KeyboardMeasure = { height: number; baseHeight: number };

export function useComposeLift() {
  const { height: windowHeight } = useWindowDimensions();
  const { bottom: navigationBarInset } = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  const [keyboard, setKeyboard] = useState<KeyboardMeasure | null>(null);
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);
  const keyboardVisibleRef = useRef(false);

  useEffect(() => {
    const dimSub = Dimensions.addEventListener('change', ({ window }: { window: ScaledSize }) => {
      if (!keyboardVisibleRef.current) {
        baseWindowHeightRef.current = window.height;
      }
    });
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      keyboardVisibleRef.current = true;
      setKeyboard({
        height: event.endCoordinates.height,
        baseHeight: baseWindowHeightRef.current,
      });
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      keyboardVisibleRef.current = false;
      baseWindowHeightRef.current = Dimensions.get('window').height;
      setKeyboard(null);
    });
    return () => {
      dimSub.remove();
      show.remove();
      hide.remove();
    };
  }, []);

  // Tylko Android: na iOS podnosi `KeyboardAvoidingView` w `Screen`, a na webie nie ma klawiatury ekranowej.
  let lift = 0;
  if (Platform.OS === 'android' && focused && keyboard && keyboard.height > 0) {
    const currentHeight = Math.min(windowHeight, Dimensions.get('window').height);
    const osShrink = Math.max(0, keyboard.baseHeight - currentHeight);
    if (osShrink < keyboard.height - OS_RESIZE_TOLERANCE) {
      const remaining = Math.max(0, keyboard.height - osShrink);
      // W trybie edge-to-edge (brak resize) `endCoordinates.height` nie zawiera paska nawigacji.
      const inset = osShrink === 0 ? navigationBarInset : 0;
      lift = Math.max(0, remaining + inset - SCREEN_BOTTOM_PADDING + KEYBOARD_GAP);
    }
  }

  return {
    lift,
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      keyboardVisibleRef.current = false;
      setKeyboard(null);
    },
  };
}
