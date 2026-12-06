/**
 * Ekran skanera: wybór trybu i źródła zdjęcia, potem scena z kaczką i workiem (`ScannerScene`).
 * Przed każdym skanem sprawdza `/api/identification/status`; bez AI albo offline pokazuje komunikat.
 */
import { useRouter } from 'expo-router';
import { Camera, Image as ImageIcon, Search } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CameraCaptureModal, openAppSettings, type ScanType } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chips } from '@/ui/Chip';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';

import { ScanApiError } from './api';
import { ScannerScene } from './components/ScannerScene';
import { ScanSummary } from './components/ScanSummary';
import { scanErrorView } from './logic';
import { useScanner, type ScanHistoryEntry } from './useScanner';

const MODES: readonly { value: ScanType; label: string }[] = [
  { value: 'pcb', label: 'Płytka PCB' },
  { value: 'device', label: 'Całe urządzenie' },
];

const AI_REQUIRED = 'Analiza AI wymaga połączenia z serwerem obsługującym AI.';

/** Czy minął czas z `Retry-After`. */
function useRetryReady(seconds: number | null, key: unknown): boolean {
  const [readyKey, setReadyKey] = useState<unknown>(null);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setReadyKey(key), seconds * 1000);
    return () => clearTimeout(timer);
  }, [key, seconds]);
  return !seconds || readyKey === key;
}

function DemoCard({ onPress }: { onPress: () => void }) {
  return (
    <Card>
      <Tag label="Przykład" tone="warn" />
      <AppText variant="p">
        Zobacz, jak działa skaner, na przykładowym zdjęciu z częściami komputera. To nie jest prawdziwa analiza AI.
      </AppText>
      <Button label="Test na zdjęciu demo" variant="secondary" onPress={onPress} />
    </Card>
  );
}

export function ScannerView() {
  const { settings } = useSettings();
  const { colors } = useAppTheme();
  const router = useRouter();
  const scanner = useScanner();
  const { phase, status } = scanner;
  const [skipped, setSkipped] = useState(false);

  const scanError = phase.kind === 'scan_error' ? phase : null;
  const retryReady = useRetryReady(scanError?.view.retryAfterSec ?? null, scanError);

  const newScan = () => {
    setSkipped(false);
    scanner.reset();
  };
  const start = (source: 'camera' | 'gallery') => {
    setSkipped(false);
    void scanner.start(source);
  };
  const startDemo = () => {
    setSkipped(false);
    scanner.startDemo();
  };
  const openHistoryItem = (entry: ScanHistoryEntry) => {
    setSkipped(true);
    scanner.openHistoryItem(entry);
  };

  // Scena: analiza (akt 1) i animacja z podsumowaniem (akty 2–7).
  if (phase.kind === 'scanning' || phase.kind === 'result') {
    const result = phase.kind === 'result' ? phase.result : null;
    const photo = phase.kind === 'result' ? phase.result.photo : phase.photo;
    return (
      <Screen fixed>
        <ScannerScene
          photo={photo}
          result={result}
          scanningCaption={phase.kind === 'scanning' && phase.demo ? 'Przykład' : 'Analiza AI…'}
          skipped={skipped}
          onSkip={() => setSkipped(true)}
          summary={result ? <ScanSummary result={result} onNewScan={newScan} /> : null}
        />
        {phase.kind === 'scanning' ? (
          <View style={styles.footer}>
            <View style={styles.footerText}>
              {phase.demo ? <Tag label="Przykład" tone="warn" /> : null}
              <AppText variant="meta" style={styles.footerNote}>
                {phase.demo
                  ? 'Dane zapisane w aplikacji, bez analizy AI.'
                  : 'Kaczka analizuje zdjęcie. To może potrwać do minuty.'}
              </AppText>
            </View>
            <Button label="Anuluj" variant="secondary" onPress={newScan} />
          </View>
        ) : null}
      </Screen>
    );
  }

  const busy = phase.kind === 'capturing' || phase.kind === 'camera';
  const enabled = status.data?.enabled === true;
  const showDemo = __DEV__ || (!settings.offline && status.data?.enabled === false);
  const statusError = status.error instanceof ScanApiError ? scanErrorView(status.error.apiError) : null;

  return (
    <Screen>
      <Heading title="Skanuj" />

      {phase.kind === 'camera' ? <CameraCaptureModal bucket="identification_scans" onResult={scanner.onCameraResult} /> : null}

      {settings.offline ? (
        <>
          <OfflineNotice />
          <Card notice>
            <AppText variant="p">{AI_REQUIRED}</AppText>
          </Card>
        </>
      ) : status.isPending ? (
        <Card>
          <View style={styles.inline}>
            <ActivityIndicator color={colors.accent} />
            <AppText variant="p">Sprawdzam moduł AI na serwerze…</AppText>
          </View>
        </Card>
      ) : status.isError ? (
        <Card notice>
          <AppText variant="p" raw={statusError?.raw}>
            {statusError?.text ?? 'Nie udało się sprawdzić modułu AI.'}
          </AppText>
          <Button label="Spróbuj ponownie" variant="secondary" loading={status.isFetching} onPress={() => void status.refetch()} />
        </Card>
      ) : !enabled ? (
        <Card notice>
          <AppText bold>ANALIZA AI NIEDOSTĘPNA</AppText>
          <AppText variant="p">{`${AI_REQUIRED} Ten serwer ma wyłączony moduł rozpoznawania.`}</AppText>
          <Button label="Sprawdź ponownie" variant="secondary" loading={status.isFetching} onPress={() => void status.refetch()} />
        </Card>
      ) : (
        <>
          <AppText variant="label">Co fotografujesz?</AppText>
          <Chips options={MODES} value={scanner.scanType} onChange={scanner.setScanType} />
          <AppText variant="small">
            {status.data?.provider_type === 'cloud'
              ? 'Zdjęcie trafi do analizy w chmurze, bez metadanych EXIF.'
              : 'Zdjęcie analizuje model na tym serwerze.'}
          </AppText>
          <Button label="Zrób zdjęcie" icon={Camera} large loading={busy} onPress={() => start('camera')} />
          <Button
            label="Z galerii"
            icon={ImageIcon}
            variant="secondary"
            disabled={busy}
            onPress={() => start('gallery')}
            style={styles.gallery}
          />
          <Button
            label="Wpisz nazwę w katalogu"
            icon={Search}
            variant="muted"
            onPress={() => router.navigate('/catalog')}
            style={styles.gallery}
          />
        </>
      )}

      {phase.kind === 'capture_error' ? (
        <Card notice>
          <AppText variant="p">{phase.view.text}</AppText>
          {phase.view.openSettings ? (
            <Button label="Otwórz ustawienia" variant="secondary" onPress={() => void openAppSettings()} />
          ) : null}
        </Card>
      ) : null}

      {scanError ? (
        <Card notice>
          <AppText variant="p" raw={scanError.view.raw} color={colors.red}>
            {scanError.view.text}
          </AppText>
          <View style={styles.actions}>
            {scanError.view.retryable ? (
              <Button
                label={retryReady ? 'Ponów' : `Ponów za ${scanError.view.retryAfterSec} s`}
                disabled={!retryReady}
                onPress={scanner.retry}
                style={styles.action}
              />
            ) : null}
            <Button label="Inne zdjęcie" variant="secondary" onPress={newScan} style={styles.action} />
          </View>
        </Card>
      ) : null}

      {showDemo ? <DemoCard onPress={startDemo} /> : null}

      <View style={styles.historyHeader}>
        <AppText variant="h2">Historia skanów</AppText>
        {scanner.history.length > 0 ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={scanner.clearHistory}>
            <AppText bold color={colors.accent} style={styles.clearHistory}>
              Wyczyść
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {scanner.history.length === 0 ? (
        <AppText variant="p">Brak skanów w tej sesji.</AppText>
      ) : (
        scanner.history.map((entry) => {
          const title = entry.result.deviceTitle ?? entry.result.summary ?? `Skan ${entry.result.scanType}`;
          return (
            <Card key={entry.id} onPress={() => openHistoryItem(entry)} accessibilityLabel={title}>
              <AppText variant="title" raw numberOfLines={2}>
                {title}
              </AppText>
              <AppText variant="meta">
                {`Części: ${entry.result.items.length}`}
                <AppText variant="meta" raw>
                  {` · ${new Date(entry.createdAt).toLocaleString('pl-PL')}`}
                </AppText>
              </AppText>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  gallery: { marginTop: 10 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10 },
  footerText: { flex: 1, minWidth: 0 },
  footerNote: { marginTop: 2 },
  historyHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  clearHistory: { fontSize: 11 },
});
