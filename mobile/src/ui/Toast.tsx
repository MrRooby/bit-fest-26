/** Krótki komunikat na dole ekranu (`.toast` z projektu), znika po 3,4 s. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

const TOAST_MS = 3400;

type ToastTone = 'ok' | 'error' | 'info';
type ToastOptions = { tone?: ToastTone; raw?: boolean };
type ToastState = { text: string; tone: ToastTone; raw?: boolean };
type ToastContextValue = { show: (text: string, options?: ToastOptions) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((message: string, options?: ToastOptions) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ text: message, tone: options?.tone ?? 'ok', raw: options?.raw });
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ show }), [show]);
  const borderColor = toast ? { ok: colors.green, error: colors.red, info: colors.accent }[toast.tone] : colors.green;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={[styles.overlay, { bottom: 80 + insets.bottom }]}>
          <View
            accessibilityLiveRegion="polite"
            style={[styles.toast, { backgroundColor: colors.toastBg, borderColor }]}
          >
            <AppText raw={toast.raw} style={styles.text}>
              {toast.text}
            </AppText>
          </View>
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
  overlay: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 20 },
  toast: { width: '92%', maxWidth: 520, alignSelf: 'center', borderWidth: 1, padding: 12 },
  text: { fontSize: 13 },
});
