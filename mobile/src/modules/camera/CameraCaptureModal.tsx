/**
 * Pełnoekranowy wizjer w aplikacji (`expo-camera`) zamiast systemowej aplikacji aparatu.
 *
 * Po naciśnięciu migawki w tym samym renderze pojawia się nieprzezroczysta kurtyna z błyskiem
 * i napisem „Przetwarzam zdjęcie…”, więc ruchomego podglądu nie widać ani przez chwilę.
 * Pod kurtyną: zdjęcie, pauza podglądu, `processImage` i `persistPhoto` (`captureFromCameraView`).
 * Kurtyna zostaje do odmontowania: rodzic w tym samym renderze chowa wizjer i pokazuje kolejny ekran.
 *
 * Uprawnienie sprawdza wołający (`ensureCameraPermission`) przed pokazaniem wizjera.
 */
import { CameraView } from 'expo-camera';
import { Flashlight, FlashlightOff, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { captureFromCameraView } from './capture';
import type { CaptureResult, PhotoBucket } from './types';

type Props = {
  /** Gdzie zapisać zdjęcie. Domyślnie `identification_scans`. */
  bucket?: PhotoBucket;
  /** Wynik: zdjęcie po obróbce, anulowanie (zamknięcie, „wstecz”) albo błąd aparatu. Wołane raz. */
  onResult: (result: CaptureResult) => void;
};

const FLASH_MS = 180;

export function CameraCaptureModal({ bucket = 'identification_scans', onResult }: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const done = useRef(false);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [flash] = useState(() => new Animated.Value(0));

  const finish = (result: CaptureResult) => {
    if (done.current) return;
    done.current = true;
    onResult(result);
  };

  const close = () => {
    if (!shooting) finish({ kind: 'cancelled' });
  };

  const shoot = () => {
    const view = camera.current;
    if (!view || !ready || shooting || done.current) return;
    setShooting(true); // kurtyna w tym samym renderze, przed jakimkolwiek await
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: FLASH_MS, useNativeDriver: true }).start();
    void captureFromCameraView(view, bucket).then(finish);
  };

  useEffect(() => {
    // Wizjer zamknięty w trakcie (np. wyjście z ekranu): wynik nikogo już nie obchodzi.
    return () => {
      done.current = true;
    };
  }, []);

  return (
    <Modal
      visible
      animationType="none"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.root}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          animateShutter={false}
          onCameraReady={() => setReady(true)}
          onMountError={(e) => finish({ kind: 'error', code: 'picker_failed', message: e.message })}
        />

        {shooting ? null : (
          <>
            <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zamknij aparat"
                hitSlop={12}
                onPress={close}
                style={styles.roundButton}
              >
                <X color="#fff" size={26} />
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Latarka"
                accessibilityState={{ checked: torch }}
                hitSlop={12}
                onPress={() => setTorch((on) => !on)}
                style={[styles.roundButton, torch && { backgroundColor: colors.accent }]}
              >
                {torch ? <Flashlight color={colors.onAccent} size={24} /> : <FlashlightOff color="#fff" size={24} />}
              </Pressable>
            </View>

            <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 28 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zrób zdjęcie"
                accessibilityState={{ disabled: !ready }}
                disabled={!ready}
                onPress={shoot}
                style={({ pressed }) => [styles.shutter, { opacity: !ready ? 0.4 : pressed ? 0.8 : 1 }]}
              >
                <View style={[styles.shutterInner, { backgroundColor: colors.accent }]} />
              </Pressable>
            </View>
          </>
        )}

        {shooting ? (
          <View style={[StyleSheet.absoluteFill, styles.curtain, { backgroundColor: colors.bg }]}>
            <ActivityIndicator size="large" color={colors.accent} />
            <AppText variant="p" style={styles.curtainText}>
              Przetwarzam zdjęcie…
            </AppText>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, { opacity: flash }]} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  roundButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 60, height: 60, borderRadius: 30 },
  curtain: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  curtainText: { textAlign: 'center' },
  flash: { backgroundColor: '#fff' },
});
