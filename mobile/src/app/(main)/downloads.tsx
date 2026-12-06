/**
 * Pobrane dane z projektu (`downloadsPage()`, GUI.md ekran 21): paczka katalogu (opcjonalnie ze zdjęciami)
 * i paczka instrukcji w lokalnym SQLite. Stan: ostatnia aktualizacja, rozmiar, liczby rekordów;
 * „Aktualizuj” pobiera tylko zmiany od zapisanego znacznika. Na www pobieranie jest niedostępne.
 */
import { Redirect } from 'expo-router';
import { Check, Download, RefreshCw, Trash2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';

import { ErrorCard, Loading } from '@/features/catalog/components/StateViews';
import { OFFLINE_SUPPORTED, useOfflineStatus, useRemovePackage, useSyncPackage } from '@/features/offline/api';
import { countsLabel, formatBytes, formatSyncDate } from '@/features/offline/logic';
import type { PackageName, PackageState } from '@/features/offline/types';
import { useWideLayout } from '@/navigation/useWideLayout';

function ImagesToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { colors, isLight } = useAppTheme();
  const t = useT();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={t('Pobierz też zdjęcia')}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.toggle, (pressed || disabled) && styles.dim]}
    >
      <View
        style={[
          styles.box,
          value
            ? { backgroundColor: colors.accent, borderColor: colors.accent }
            : { backgroundColor: isLight ? colors.panel : colors.text, borderColor: colors.muted },
        ]}
      >
        {value ? <Check size={11} color={colors.onAccent} strokeWidth={3.5} /> : null}
      </View>
      <AppText color={colors.muted} style={styles.toggleText}>
        Pobierz też zdjęcia
      </AppText>
    </Pressable>
  );
}

type PackageCardProps = {
  title: string;
  empty: string;
  state: PackageState | null;
  children?: ReactNode;
};

function PackageCard({ title, empty, state, children }: PackageCardProps) {
  const t = useT();
  const { settings } = useSettings();
  return (
    <Card>
      <AppText bold>{title}</AppText>
      {state ? (
        <>
          <AppText raw variant="p" style={styles.flat}>
            {`${t('Ostatnia aktualizacja')}: ${formatSyncDate(state.syncedAt)} · ${formatBytes(state.bytes)}`}
          </AppText>
          <AppText variant="p" style={styles.flat}>
            {countsLabel(state)}
          </AppText>
          {settings.serverUrl && state.serverUrl !== settings.serverUrl ? (
            <AppText raw variant="p" style={styles.flat}>
              {`${t('Dane pochodzą z innego serwera')}: ${state.serverUrl}. ${t('Aktualizacja pobierze je od nowa.')}`}
            </AppText>
          ) : null}
        </>
      ) : (
        <AppText variant="p">{empty}</AppText>
      )}
      {children}
    </Card>
  );
}

function PhoneDownloadsScreen() {
  const { settings } = useSettings();
  const toast = useToast();
  const status = useOfflineStatus();
  const sync = useSyncPackage();
  const remove = useRemovePackage();
  const [imagesChoice, setImagesChoice] = useState<boolean | null>(null);

  const catalog = status.data?.catalog ?? null;
  const instructions = status.data?.instructions ?? null;
  const withImages = imagesChoice ?? catalog?.withImages ?? false;
  const busy = sync.isPending || remove.isPending;
  const syncing = sync.isPending ? sync.variables?.name : undefined;
  const removing = remove.isPending ? remove.variables : undefined;
  const canDownload = !settings.offline && !!settings.serverUrl && !busy;

  function download(name: PackageName) {
    sync.mutate(
      { name, withImages: name === 'catalog' ? withImages : false },
      {
        onSuccess: (full) => toast.show(full ? 'Pobrano dane.' : 'Zaktualizowano dane.'),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  function erase(name: PackageName) {
    remove.mutate(name, {
      onSuccess: () => toast.show('Usunięto pobrane dane.'),
      onError: (error) => toast.show(describeError(error)),
    });
  }

  function buttons(name: PackageName, state: PackageState | null, labels: { download: string; remove: string }) {
    return (
      <View style={styles.actions}>
        <Button
          label={state ? 'Aktualizuj' : labels.download}
          icon={state ? RefreshCw : Download}
          onPress={() => download(name)}
          disabled={!canDownload}
          loading={syncing === name}
          style={styles.action}
        />
        {state ? (
          <Button
            label={labels.remove}
            icon={Trash2}
            variant="muted"
            onPress={() => erase(name)}
            disabled={busy}
            loading={removing === name}
            style={styles.action}
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen refreshing={status.isRefetching} onRefresh={OFFLINE_SUPPORTED ? () => status.refetch() : undefined}>
      <Heading title="Pobrane dane" description="Katalog i instrukcje do pracy bez internetu." />
      {!OFFLINE_SUPPORTED ? (
        <Card notice>
          <AppText variant="p" style={styles.flat}>
            Pobieranie danych jest dostępne w aplikacji na telefon.
          </AppText>
        </Card>
      ) : (
        <>
          {settings.offline ? (
            <Card notice>
              <AppText variant="p" style={styles.flat}>
                Pobieranie i aktualizacja wymagają połączenia z serwerem. Przejdź online w Ustawieniach.
              </AppText>
            </Card>
          ) : null}
          {status.isPending ? <Loading /> : null}
          {status.isError ? <ErrorCard error={status.error} onRetry={() => status.refetch()} /> : null}
          {status.data ? (
            <>
              <PackageCard title="Katalog komponentów i urządzeń" empty="Nie pobrano." state={catalog}>
                <ImagesToggle value={withImages} onChange={setImagesChoice} disabled={busy} />
                <AppText variant="small" style={styles.hint}>
                  Zdjęcia znacznie zwiększają rozmiar paczki i czas pobierania.
                </AppText>
                {catalog && withImages !== catalog.withImages ? (
                  <AppText variant="small" style={styles.hint}>
                    Zmiana opcji zdjęć pobierze katalog od nowa.
                  </AppText>
                ) : null}
                {buttons('catalog', catalog, { download: 'Pobierz katalog', remove: 'Usuń dane' })}
              </PackageCard>
              <PackageCard title="Instrukcje" empty="Brak pobranych instrukcji." state={instructions}>
                <AppText variant="small" style={styles.hint}>
                  Paczka instrukcji nie zawiera zdjęć.
                </AppText>
                {buttons('instructions', instructions, { download: 'Pobierz instrukcje', remove: 'Usuń instrukcje' })}
              </PackageCard>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flat: { marginVertical: 4 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 2, marginTop: 10 },
  box: { width: 14, height: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  toggleText: { fontSize: 11 },
  dim: { opacity: 0.7 },
  hint: { marginTop: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  action: { flex: 1, minWidth: 125 },
});

export default function DownloadsScreen() {
  return useWideLayout() ? <Redirect href="/settings" /> : <PhoneDownloadsScreen />;
}
