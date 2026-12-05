/**
 * Kafelek „AI Kaczka” z Home (`.duck-tile` z projektu). Zamiast emoji z projektu kaczka
 * ze sprite'ów wersji webowej; w etapie 6 dochodzi animacja.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

const DUCK_IDLE = require('../../assets/duck/idle_closed.png');

type Props = { onPress: () => void };

export function DuckTile({ onPress }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('AI Kaczka')}
      onPress={onPress}
      style={({ pressed }) => [styles.pressable, pressed && { opacity: 0.9 }]}
    >
      <LinearGradient
        colors={colors.duckTile}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.tile, { borderColor: colors.accent }]}
      >
        <Image source={DUCK_IDLE} style={styles.duck} resizeMode="contain" accessibilityIgnoresInvertColors />
        <AppText bold color={colors.accent} style={styles.title}>
          AI Kaczka
        </AppText>
        <AppText color={colors.muted} style={styles.subtitle}>
          KWA! POROZMAWIAJMY O ELEKTRONICE
        </AppText>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { width: '100%' },
  tile: {
    minHeight: 260,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  duck: { width: 150, height: 150 },
  title: { fontSize: 19 },
  subtitle: { fontSize: 11, textAlign: 'center' },
});
