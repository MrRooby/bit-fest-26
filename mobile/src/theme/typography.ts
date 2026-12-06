/**
 * Font i rozmiary tekstu z projektu (Space Mono, nagłówki h1/h2, akapit, metadane).
 * W React Native pogrubienie fontu z pliku wymaga osobnej rodziny, stąd `FONT.bold`.
 */
import {
  SpaceMono_400Regular,
  SpaceMono_700Bold,
} from '@expo-google-fonts/space-mono';

export const FONT_ASSETS = {
  SpaceMono_400Regular,
  SpaceMono_700Bold,
  OctinSpraypaint: require('../../assets/fonts/OctinSpraypaint-Regular.otf'),
};

export const FONT = {
  regular: 'SpaceMono_400Regular',
  bold: 'SpaceMono_700Bold',
  brand: 'OctinSpraypaint',
} as const;

/** Odstępy z CSS projektu (px w przeglądarce = dp na telefonie). */
export const SPACE = {
  screenX: 18,
  screenTop: 19,
  screenBottom: 28,
  card: 14,
  gap: 10,
} as const;
