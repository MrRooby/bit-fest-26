/**
 * Główny układ aplikacji: font, ustawienia, klient zapytań, komunikaty i konfiguracja aparatu.
 * Bez wybranego serwera i nicka aplikacja pokazuje tylko ekran Start.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LoadingDuck } from '@/duck/LoadingDuck';
import { configureCamera, startUploadQueue } from '@/modules/camera';
import { SettingsProvider, useSettings } from '@/settings/SettingsProvider';
import { FONT_ASSETS } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { ToastProvider } from '@/ui/Toast';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Ekran powitalny mógł już zniknąć (np. przeładowanie w trybie deweloperskim).
});

function CameraBridge() {
  const { settings } = useSettings();
  const current = useRef(settings);

  useEffect(() => {
    current.current = settings;
  }, [settings]);

  useEffect(() => {
    configureCamera({
      getBaseUrl: () => current.current.serverUrl,
      getUsername: () => current.current.username,
    });
    // Kolejka zdjęć do /api/images: wysyła zaległe po starcie i po powrocie sieci.
    let stop: (() => void) | null = null;
    let cancelled = false;
    startUploadQueue()
      .then((unsubscribe) => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch(() => {
        // Kolejka nie wystartowała (np. uszkodzony zapis); zdjęcia wyjdą przy następnym flush().
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { settings, loaded } = useSettings();
  const theme = useAppTheme();
  const ready = loaded && fontsReady;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  const configured = !!settings.serverUrl && !!settings.username;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {ready ? (
        <>
          <StatusBar style={theme.isLight ? 'dark' : 'light'} />
          <ToastProvider>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg } }}>
              <Stack.Protected guard={configured} redirectTo="/start">
                <Stack.Screen name="(main)" />
              </Stack.Protected>
              <Stack.Screen name="start" />
            </Stack>
          </ToastProvider>
        </>
      ) : null}
      <LoadingDuck visible={!ready} />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <QueryClientProvider client={queryClient}>
          <CameraBridge />
          {/* Gdy font się nie wczyta, aplikacja działa na foncie systemowym. */}
          <RootNavigator fontsReady={fontsLoaded || !!fontError} />
        </QueryClientProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
