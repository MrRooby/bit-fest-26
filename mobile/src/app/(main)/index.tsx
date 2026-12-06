/** Home z projektu: powitanie, wyszukiwarka katalogu, AI Kaczka i „Zrób zdjęcie”. */
import { useRouter } from 'expo-router';
import { Camera, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { DuckTile } from '@/duck/DuckTile';
import { useT } from '@/i18n/useT';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { DeskHome } from '@/desk/screens/Home';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneHomeScreen() {
  const { colors } = useAppTheme();
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);

  function search() {
    const q = query.trim();
    router.navigate({ pathname: '/catalog', params: q ? { q } : {} });
  }

  return (
    <Screen>
      <Heading title="Witaj w warsztacie" description="Drugie życie elektroniki zaczyna się tutaj." />
      <View
        style={[
          styles.search,
          { backgroundColor: colors.inputBg, borderColor: focused ? colors.accent : colors.line },
        ]}
      >
        <Search size={19} color={colors.accent} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={search}
          returnKeyType="search"
          placeholder={t('Wpisz nazwę lub model…')}
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          accessibilityLabel={t('Wyszukaj w katalogu')}
          style={[styles.input, { color: colors.text, fontFamily: FONT.regular }]}
        />
        <Pressable accessibilityRole="button" onPress={search} hitSlop={8}>
          <AppText bold color={colors.accent} style={styles.searchButton}>
            Szukaj
          </AppText>
        </Pressable>
      </View>
      <DuckTile onPress={() => router.push('/duck-chat')} />
      <Button label="Zrób zdjęcie" icon={Camera} large onPress={() => router.push('/scanner')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    // 16 px od opisu jak w projekcie: opis ma już 8 px dolnego marginesu.
    marginTop: 8,
    marginBottom: 12,
  },
  input: { flex: 1, minWidth: 0, height: 48, fontSize: 12, padding: 0 },
  searchButton: { fontSize: 11, paddingVertical: 12 },
});

export default function HomeScreen() {
  return useWideLayout() ? <DeskHome /> : <PhoneHomeScreen />;
}
