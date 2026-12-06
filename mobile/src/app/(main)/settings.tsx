/** Ustawienia z projektu: Wygląd (paleta, język), Połączenie (tryb, serwer), Dane i konto. */
import { useRouter } from 'expo-router';
import { Languages, Palette, Wifi, WifiOff } from 'lucide-react-native';
import { useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LANGUAGES, LANGUAGE_NAMES } from '@/i18n/translate';
import { useSettings } from '@/settings/SettingsProvider';
import { THEMES, THEME_IDS } from '@/theme/themes';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { DeskSettings } from '@/desk/screens/Settings';
import { useWideLayout } from '@/navigation/useWideLayout';

type IconType = ComponentType<{ size?: number; color?: string }>;

function SettingRow({ icon: Icon, label, children, last }: { icon: IconType; label: string; children: ReactNode; last?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colors.line }]}>
      <View style={styles.rowLabel}>
        <Icon size={17} color={colors.accent} />
        <AppText style={styles.rowText}>{label}</AppText>
      </View>
      {children}
    </View>
  );
}

function ListButton({ label, onPress, last, raw }: { label: string; onPress: () => void; last?: boolean; raw?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.listButton,
        !last && { borderBottomWidth: 1, borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.panel2 },
      ]}
    >
      <AppText bold raw={raw} style={styles.listText}>
        {label}
      </AppText>
    </Pressable>
  );
}

function PhoneSettingsScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { settings, update } = useSettings();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);

  return (
    <Screen>
      <Heading title="Ustawienia" />

      <AppText variant="h2">Wygląd</AppText>
      <Card>
        <SettingRow icon={Palette} label="Paleta kolorów">
          <Button label="Wybierz paletę" variant="secondary" onPress={() => setPaletteOpen((open) => !open)} />
        </SettingRow>
        {paletteOpen ? (
          <View style={styles.palettes}>
            {THEME_IDS.map((id) => {
              const theme = THEMES[id];
              const selected = settings.theme === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={theme.name}
                  onPress={() => update({ theme: id })}
                  style={[
                    styles.palette,
                    {
                      backgroundColor: colors.panel2,
                      borderColor: selected ? colors.accent : colors.line,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                >
                  <View style={styles.swatches}>
                    {theme.swatches.map((color, index) => (
                      <View key={`${id}-${index}`} style={[styles.swatch, { backgroundColor: color }]} />
                    ))}
                  </View>
                  <AppText bold raw style={styles.paletteName}>
                    {theme.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <SettingRow icon={Languages} label="Język" last={!languageOpen}>
          <Button
            label={LANGUAGE_NAMES[settings.language]}
            raw
            variant="secondary"
            onPress={() => setLanguageOpen((open) => !open)}
          />
        </SettingRow>
        {languageOpen ? (
          <View>
            {LANGUAGES.map((language, index) => (
              <ListButton
                key={language}
                raw
                label={`${settings.language === language ? '■ ' : ''}${LANGUAGE_NAMES[language]}`}
                last={index === LANGUAGES.length - 1}
                onPress={() => {
                  update({ language });
                  setLanguageOpen(false);
                }}
              />
            ))}
          </View>
        ) : null}
      </Card>

      <AppText variant="h2">Połączenie</AppText>
      <Card>
        <SettingRow icon={settings.offline ? WifiOff : Wifi} label={settings.offline ? 'Tryb offline' : 'Tryb online'} last>
          <Button
            label={settings.offline ? 'Przejdź online' : 'Przejdź offline'}
            variant="secondary"
            onPress={() => update({ offline: !settings.offline })}
          />
        </SettingRow>
        <AppText variant="meta" raw>
          {settings.serverUrl}
        </AppText>
        <View style={styles.actions}>
          <Button
            label="Zmień serwer"
            variant="secondary"
            style={styles.flex}
            onPress={() => router.push('/start')}
          />
        </View>
      </Card>

      <AppText variant="h2">Dane i konto</AppText>
      <Card style={styles.list}>
        <ListButton label="Pobrane dane" onPress={() => router.push('/downloads')} />
        <ListButton label="Zmień użytkownika" onPress={() => router.push({ pathname: '/start', params: { krok: 'uzytkownik' } })} />
        <ListButton label="Profil" onPress={() => router.navigate('/profile')} last={!__DEV__} />
        {__DEV__ ? <ListButton label="Test aparatu (deweloperski)" onPress={() => router.push('/dev-camera')} last /> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13 },
  rowLabel: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  rowText: { fontSize: 11 },
  palettes: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingVertical: 12 },
  palette: { width: '31%', flexGrow: 1, minHeight: 82, padding: 8, paddingHorizontal: 4 },
  swatches: { flexDirection: 'row', height: 22, marginBottom: 7 },
  swatch: { flex: 1 },
  paletteName: { fontSize: 9, letterSpacing: 0.36 },
  actions: { flexDirection: 'row', marginTop: 13 },
  flex: { flex: 1 },
  list: { paddingVertical: 0 },
  listButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  listText: { fontSize: 11 },
});

export default function SettingsScreen() {
  return useWideLayout() ? <DeskSettings /> : <PhoneSettingsScreen />;
}
