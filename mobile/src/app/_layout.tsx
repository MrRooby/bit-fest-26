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
import { Platform, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useImageWarmup } from '@/api/imageWarmup';
import { defaultDeskServer } from '@/desk/shell/defaultServer';
import { LoadingDuck } from '@/duck/LoadingDuck';
import { isWideLayout } from '@/features/desk/logic';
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

/** Pobiera zdjęcia z pierwszych stron list do cache zaraz po starcie. */
function ImageWarmup() {
  useImageWarmup();
  return null;
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { settings, loaded, update } = useSettings();
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = isWideLayout(width);
  const ready = loaded && fontsReady && (!wide || !!settings.serverUrl);

  // PC: aplikacja nie zaczyna od wyboru serwera — bez zapisanego adresu bierze domyślny.
  useEffect(() => {
    if (wide && loaded && !settings.serverUrl) {
      const url = defaultDeskServer();
      if (url) update({ serverUrl: url });
    }
  }, [wide, loaded, settings.serverUrl, update]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // PC: przeglądanie bez wybranego użytkownika (wybór w panelu „Kto pracuje?”). Telefon bez zmian.
  const configured = wide ? !!settings.serverUrl : !!settings.serverUrl && !!settings.username;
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
  const [fontsLoaded, fontError] = useFonts(
    // Ikony Nerd Fonts tylko dla widoku PC (www); telefon ich nie ładuje.
    Platform.OS === 'web' ? { ...FONT_ASSETS, NerdSymbols: require('../../assets/fonts/SymbolsNerdFont-Regular.ttf'), OctinSpraypaint: require('../../assets/fonts/OctinSpraypaint-Regular.otf') } : FONT_ASSETS,
  );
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
          <ImageWarmup />
          {/* Gdy font się nie wczyta, aplikacja działa na foncie systemowym. */}
          <RootNavigator fontsReady={fontsLoaded || !!fontError} />
        </QueryClientProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
