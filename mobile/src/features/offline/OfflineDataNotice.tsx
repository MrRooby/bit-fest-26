/** Komunikaty trybu offline dla Katalogu: brak pobranej paczki i akcje wymagające serwera. */
import { useRouter } from 'expo-router';
import { Download } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';

import { OFFLINE_SUPPORTED } from './storage';
import type { PackageName } from './types';

const MISSING: Record<PackageName, string> = {
  catalog: 'Katalog nie jest pobrany. Pobierz go w „Pobrane dane”, żeby korzystać z niego bez internetu.',
  instructions: 'Instrukcje nie są pobrane. Pobierz je w „Pobrane dane”, żeby korzystać z nich bez internetu.',
};

export function OfflineDataNotice({ name }: { name: PackageName }) {
  const router = useRouter();
  return (
    <Card notice>
      <AppText bold>POŁĄCZENIE WYMAGANE</AppText>
      <AppText variant="p">
        {OFFLINE_SUPPORTED ? MISSING[name] : 'Pobieranie danych jest dostępne w aplikacji na telefon.'}
      </AppText>
      <Button label="Pobrane dane" icon={Download} variant="secondary" onPress={() => router.push('/downloads')} />
    </Card>
  );
}

/** Ekran szczegółów w trybie offline bez pobranej paczki. */
export function OfflineDataScreen({ title, name }: { title: string; name: PackageName }) {
  return (
    <Screen>
      <Heading title={title} />
      <OfflineDataNotice name={name} />
    </Screen>
  );
}

/** Informacja przy akcji lub sekcji, która w trybie offline jest wyłączona. */
export function ServerOnlyNote({ text = 'Wymaga połączenia z serwerem.' }: { text?: string }) {
  return (
    <AppText variant="p" style={styles.note}>
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 0 },
});
