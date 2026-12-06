/**
 * Obszar treści ekranu (`main` z projektu): przewijany, z marginesami 19/18/28.
 * Po otwarciu klawiatury przewija tak, żeby pole, w którym się pisze, było nad klawiaturą.
 */
import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { keyboardTopFromEvent, useKeyboardInset } from '@/features/community/useKeyboardInset';
import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

/** Odstęp między dolną krawędzią pola a górą klawiatury. */
const KEYBOARD_GAP = 16;

/** Przewija `ScrollView` tak, żeby aktywne pole było nad klawiaturą (górna krawędź klawiatury: `keyboardTop`). */
type ScrollRef = ComponentRef<typeof ScrollView>;

function useScrollToFocusedInput(
  scrollRef: RefObject<ScrollRef | null>,
  offset: RefObject<number>,
  navigationBarInset: number,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      const keyboardTop = Platform.OS === 'android' ? keyboardTopFromEvent(event, navigationBarInset) : event.endCoordinates.screenY;
      if (timer) clearTimeout(timer);
      // Chwila na dopisanie odstępu pod treścią (inaczej nie byłoby dokąd przewinąć).
      timer = setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput();
        if (!input) return;
        input.measureInWindow((_x, y, _width, height) => {
          const overlap = y + height + KEYBOARD_GAP - keyboardTop;
          if (overlap > 0) scrollRef.current?.scrollTo({ y: offset.current + overlap, animated: true });
        });
      }, 120);
    });
    return () => {
      show.remove();
      if (timer) clearTimeout(timer);
    };
  }, [scrollRef, offset, navigationBarInset, enabled]);
}

type Props = {
  children: ReactNode;
  /** Bez przewijania (np. czat z własną listą). */
  fixed?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
};

export function Screen({ children, fixed, refreshing, onRefresh }: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { ref: keyboardRef, onLayout: onKeyboardLayout, inset: keyboardInset } = useKeyboardInset(!fixed);
  const scrollRef = useRef<ScrollRef>(null);
  const scrollOffset = useRef(0);
  useScrollToFocusedInput(scrollRef, scrollOffset, insets.bottom, !fixed);

  const content = fixed ? (
    <View style={[styles.fixed, { backgroundColor: colors.bg }]}>{children}</View>
  ) : (
    <View ref={keyboardRef} onLayout={onKeyboardLayout} style={styles.flex}>
      <ScrollView
        ref={scrollRef}
        onScroll={(event) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        style={{ backgroundColor: colors.bg }}
        contentContainerStyle={[styles.content, { paddingBottom: SPACE.screenBottom + keyboardInset }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={onRefresh}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.panel}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </View>
  );
  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 60 : 0}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: SPACE.screenTop,
    paddingHorizontal: SPACE.screenX,
    paddingBottom: SPACE.screenBottom,
  },
  fixed: {
    flex: 1,
    paddingTop: SPACE.screenTop,
    paddingHorizontal: SPACE.screenX,
    paddingBottom: 12,
  },
});
