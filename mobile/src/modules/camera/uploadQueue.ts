/**
 * Kolejka zdjęć do `/api/images`.
 *
 * Potrzebna, bo backend przyjmuje zdjęcie tylko do istniejącego rekordu (404 w przeciwnym razie)
 * i bo w terenie bywa brak zasięgu. Przepływ „nowy komponent ze zdjęciami”:
 *   1. `enqueueDraftPhoto(draftId, photo)`  → status `waiting_for_item`
 *   2. GUI tworzy rekord (np. POST /api/components) i dostaje `id`
 *   3. `attachToItem(draftId, 'component', id)` → `pending`, od razu `flush()`
 *   4. `flush()` wysyła po kolei; po sukcesie usuwa plik i wpis
 *
 * Stan trzymany w AsyncStorage (na start). Po dojściu lokalnego SQLite z etapu 3 można przenieść
 * `load`/`save` do tabeli bez zmiany API.
 * Skany AI NIE idą przez kolejkę: mają własny status w historii skanów.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { randomUUID } from 'expo-crypto';

import { QUEUE_MAX_ATTEMPTS, QUEUE_STALE_DRAFT_MS } from './config';
import { cleanupOrphans, deletePhoto, photoExists } from './photoStore';
import { uploadImage } from './upload';
import type { ApiErrorKind, ImageItemType, LocalPhoto, QueueEntry } from './types';

const STORAGE_KEY = 'camera.uploadQueue.v1';

/** Błędy, których ponowienie nic nie da: wpis przechodzi w `failed`. */
const PERMANENT_ERRORS: ReadonlySet<ApiErrorKind> = new Set([
  'too_large',
  'unsupported',
  'validation',
  'not_found',
  'unauthorized',
  'no_server',
]);

type Listener = (entries: QueueEntry[]) => void;
const listeners = new Set<Listener>();

// Wszystkie zmiany stanu idą po kolei przez ten łańcuch, żeby równoległe wywołania się nie nadpisywały.
let chain: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

async function load(): Promise<QueueEntry[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueueEntry[]) : [];
  } catch {
    return [];
  }
}

async function save(entries: QueueEntry[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  for (const listener of listeners) listener(entries);
}

function update(mutate: (entries: QueueEntry[]) => QueueEntry[]): Promise<QueueEntry[]> {
  return serialized(async () => {
    const next = mutate(await load());
    await save(next);
    return next;
  });
}

function newEntry(photo: LocalPhoto, fields: Partial<QueueEntry>): QueueEntry {
  return {
    id: randomUUID(),
    localUri: photo.uri,
    sizeBytes: photo.sizeBytes,
    status: 'pending',
    draftId: null,
    itemType: null,
    itemId: null,
    attempts: 0,
    lastError: null,
    createdAt: Date.now(),
    ...fields,
  };
}

export function getQueue(): Promise<QueueEntry[]> {
  return serialized(load);
}

/** Powiadamia o każdej zmianie kolejki. Zwraca funkcję wypisania. */
export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Zdjęcie do formularza, którego rekord jeszcze nie istnieje. */
export async function enqueueDraftPhoto(draftId: string, photo: LocalPhoto): Promise<QueueEntry> {
  const entry = newEntry(photo, { draftId, status: 'waiting_for_item' });
  await update((entries) => [...entries, entry]);
  return entry;
}

/** Zdjęcie do istniejącego rekordu. */
export async function enqueueForItem(itemType: ImageItemType, itemId: number, photo: LocalPhoto): Promise<QueueEntry> {
  const entry = newEntry(photo, { itemType, itemId });
  await update((entries) => [...entries, entry]);
  void flush();
  return entry;
}

/** Rekord szkicu powstał: zdjęcia z `draftId` dostają cel i ruszają w drogę. */
export async function attachToItem(draftId: string, itemType: ImageItemType, itemId: number): Promise<void> {
  await update((entries) =>
    entries.map((e) =>
      e.draftId === draftId && e.status === 'waiting_for_item' ? { ...e, itemType, itemId, status: 'pending' } : e,
    ),
  );
  void flush();
}

/** Formularz zamknięty bez zapisu: usuwa zdjęcia szkicu. */
export async function discardDraft(draftId: string): Promise<void> {
  await update((entries) => {
    for (const e of entries) if (e.draftId === draftId && e.status === 'waiting_for_item') deletePhoto(e.localUri);
    return entries.filter((e) => !(e.draftId === draftId && e.status === 'waiting_for_item'));
  });
}

/** Usuwa pojedyncze zdjęcie z kolejki (np. użytkownik usunął je z formularza). */
export async function removeEntry(id: string): Promise<void> {
  await update((entries) => {
    const entry = entries.find((e) => e.id === id);
    if (entry) deletePhoto(entry.localUri);
    return entries.filter((e) => e.id !== id);
  });
}

/** Ręczne ponowienie wpisu `failed`. */
export async function retryEntry(id: string): Promise<void> {
  await update((entries) =>
    entries.map((e) => (e.id === id && e.status === 'failed' ? { ...e, status: 'pending', attempts: 0 } : e)),
  );
  void flush();
}

let flushing: Promise<void> | null = null;

/** Wysyła wszystkie wpisy `pending`, po jednym. Równoległe wywołania czekają na trwające. */
export function flush(): Promise<void> {
  if (!flushing) {
    flushing = runFlush().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function runFlush(): Promise<void> {
  for (;;) {
    const entries = await getQueue();
    const entry = entries.find((e) => e.status === 'pending');
    if (!entry || entry.itemType === null || entry.itemId === null) return;

    if (!photoExists(entry.localUri)) {
      await update((all) => all.filter((e) => e.id !== entry.id));
      continue;
    }

    await update((all) => all.map((e) => (e.id === entry.id ? { ...e, status: 'uploading' } : e)));
    const result = await uploadImage(
      { uri: entry.localUri, sizeBytes: entry.sizeBytes, width: 0, height: 0 },
      entry.itemType,
      entry.itemId,
    );

    if (result.ok) {
      deletePhoto(entry.localUri);
      await update((all) => all.filter((e) => e.id !== entry.id));
      continue;
    }

    const attempts = entry.attempts + 1;
    const permanent = PERMANENT_ERRORS.has(result.error.kind) || attempts >= QUEUE_MAX_ATTEMPTS;
    await update((all) =>
      all.map((e) =>
        e.id === entry.id
          ? { ...e, attempts, lastError: result.error, status: permanent ? 'failed' : 'pending' }
          : e,
      ),
    );
    // Błąd przejściowy (sieć, timeout, 5xx): nie mielimy dalej, czekamy na następny `flush()`.
    if (!permanent) return;
  }
}

/**
 * Wołać raz przy starcie aplikacji:
 * - wpisy `uploading` po przerwanym procesie wracają do `pending`,
 * - porzucone szkice starsze niż `QUEUE_STALE_DRAFT_MS` są usuwane,
 * - pliki bez wpisu w kolejce są sprzątane,
 * - wysyłka rusza teraz i przy każdym powrocie sieci.
 * Zwraca funkcję zatrzymującą nasłuch sieci.
 */
export async function startUploadQueue(): Promise<() => void> {
  const now = Date.now();
  const entries = await update((all) =>
    all
      .filter((e) => {
        const stale = e.status === 'waiting_for_item' && now - e.createdAt > QUEUE_STALE_DRAFT_MS;
        if (stale) deletePhoto(e.localUri);
        return !stale;
      })
      .map((e) => (e.status === 'uploading' ? { ...e, status: 'pending' } : e)),
  );
  cleanupOrphans(
    'pending_uploads',
    entries.map((e) => e.localUri),
  );

  void flush();
  let wasConnected = true;
  const unsubscribe = NetInfo.addEventListener((state) => {
    const connected = state.isConnected === true;
    if (connected && !wasConnected) void flush();
    wasConnected = connected;
  });
  return unsubscribe;
}
