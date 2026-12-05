/** Krótki komunikat na dole ekranu (`.toast` z projektu), znika po 3,4 s. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

const TOAST_MS = 3400;

type ToastContextValue = { show: (text: string) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((message: string) => {
    if (timer.current) clearTimeout(timer.current);
    setText(message);
    timer.current = setTimeout(() => setText(null), TOAST_MS);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {text ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.toast,
            { bottom: 80 + insets.bottom, backgroundColor: colors.toastBg, borderColor: colors.green },
          ]}
        >
          <AppText style={styles.text}>{text}</AppText>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast poza ToastProvider');
  return value;
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: 18, right: 18, borderWidth: 1, padding: 12, zIndex: 20 },
  text: { fontSize: 11 },
});
