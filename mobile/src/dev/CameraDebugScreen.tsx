/**
 * ROBOCZY ekran do testów modułu aparatu na telefonie. Nie jest częścią GUI:
 * do zastąpienia przez prawdziwe ekrany (patrz docs/mobile/plan_aparat.md, sekcja 5.2).
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { FIXED_SERVER_URL } from '@/settings/settings';

import {
  configureCamera,
  getIdentificationStatus,
  identify,
  openAppSettings,
  pickFromGallery,
  recoverPendingCapture,
  startUploadQueue,
  takePhoto,
  type CaptureResult,
  type LocalPhoto,
  type ScanType,
} from '../modules/camera';

export default function CameraDebugScreen() {
  const [serverUrl, setServerUrl] = useState(FIXED_SERVER_URL);
  const [photo, setPhoto] = useState<LocalPhoto | null>(null);
  const [log, setLog] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const urlRef = useRef(serverUrl);
  useEffect(() => {
    urlRef.current = serverUrl;
  }, [serverUrl]);

  const print = (label: string, value: unknown) =>
    setLog((prev) => `${label}: ${JSON.stringify(value, null, 2)}\n\n${prev}`);

  useEffect(() => {
    configureCamera({ getBaseUrl: () => urlRef.current || null, getUsername: () => null });
    let stop: (() => void) | undefined;
    (async () => {
      const recovered = await recoverPendingCapture();
      if (recovered) {
        print('odzyskane po ubiciu aplikacji', recovered);
        if (recovered.result.kind === 'ok') setPhoto(recovered.result.photo);
      }
      stop = await startUploadQueue();
    })();
    return () => stop?.();
  }, []);

  const handleCapture = (result: CaptureResult) => {
    print('capture', result);
    if (result.kind === 'ok') setPhoto(result.photo);
  };

  const runIdentify = async (scanType: ScanType) => {
    if (!photo) return;
    abortRef.current = new AbortController();
    print('identify', 'wysyłam…');
    const result = await identify(photo, scanType, { signal: abortRef.current.signal });
    print('identify', result);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Test modułu aparatu</Text>
      <TextInput style={styles.input} value={serverUrl} onChangeText={setServerUrl} autoCapitalize="none" />
      <View style={styles.row}>
        <Button title="Status AI" onPress={async () => print('status', await getIdentificationStatus())} />
        <Button title="Aparat" onPress={async () => handleCapture(await takePhoto({ context: { purpose: 'debug' } }))} />
        <Button title="Galeria" onPress={async () => handleCapture(await pickFromGallery({ bucket: 'identification_scans' }))} />
      </View>
      <View style={styles.row}>
        <Button title="Skan PCB" disabled={!photo} onPress={() => runIdentify('pcb')} />
        <Button title="Skan urządzenia" disabled={!photo} onPress={() => runIdentify('device')} />
        <Button title="Anuluj" onPress={() => abortRef.current?.abort()} />
        <Button title="Ustawienia" onPress={openAppSettings} />
      </View>
      {photo && (
        <Image source={{ uri: photo.uri }} style={{ width: '100%', aspectRatio: photo.width / photo.height }} />
      )}
      <Text style={styles.log}>{log}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingTop: 48, gap: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  input: { borderWidth: 1, borderColor: '#999', padding: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  log: { fontFamily: 'monospace', fontSize: 11 },
});
