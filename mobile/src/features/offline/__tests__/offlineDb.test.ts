import { createTestDb } from '@/modules/identification/testing/testDb';

import { createOfflineRepository, migrate, type OfflineRepository } from '../offlineDb';
import { syncPackage, type SyncFetcher } from '../sync';
import type { CatalogSync, InstructionsSync, SyncComponent, SyncDevice } from '../types';

const T = '2026-12-05T20:03:49';
const SERVER = 'http://127.0.0.1:8000';

function component(id: number, extra: Partial<SyncComponent> = {}): SyncComponent {
  return {
    id,
    part_number: `PN${id}`,
    name: `Komponent ${id}`,
    manufacturer: 'Texas',
    category: 'stabilizator',
    description: null,
    manufacturer_doc_url: null,
    alldatasheet_url: null,
    trust_points: 0,
    trust_rank: 'new',
    created_by: 1,
    created_at: T,
    updated_at: T,
    deleted_at: null,
    ...extra,
  };
}

function device(id: number, extra: Partial<SyncDevice> = {}): SyncDevice {
  return {
    id,
    manufacturer: 'TP-Link',
    model: `Archer C${id}`,
    category: 'router',
    description: null,
    manufacturer_doc_url: 'https://tp-link.com/doc',
    trust_points: 12,
    trust_rank: 'confirmed',
    created_by: 1,
    created_at: T,
    updated_at: T,
    deleted_at: null,
    ...extra,
  };
}

function catalog(extra: Partial<CatalogSync> = {}): CatalogSync {
  return {
    since: null,
    cursor: '2026-12-05T21:00:00',
    components: [
      component(1, { part_number: 'NE555', name: 'Timer', category: 'układ czasowy' }),
      component(2, { part_number: 'LM317', name: 'Stabilizator', trust_points: 60, trust_rank: 'trusted' }),
      component(3, { part_number: 'AB_100%', name: 'Dziwny' }),
    ],
    devices: [device(7)],
    device_trade_names: [{ id: 1, device_id: 7, trade_name: 'AC1750 Router', updated_at: T, deleted_at: null }],
    device_eans: [{ id: 1, device_id: 7, ean: '5901234123457', updated_at: T, deleted_at: null }],
    device_components: [
      { device_id: 7, component_id: 2, quantity: 3, updated_at: T, deleted_at: null },
      { device_id: 7, component_id: 1, quantity: 1, updated_at: T, deleted_at: null },
    ],
    images: null,
    ...extra,
  };
}

const instructions: InstructionsSync = {
  since: null,
  cursor: '2026-12-05T21:00:00',
  instructions: [
    { id: 1, title: 'Migacz LED', content: '## Kroki', author_id: 2, created_at: T, updated_at: T, deleted_at: null },
    {
      id: 2,
      title: 'Zasilacz',
      content: 'Treść',
      author_id: 3,
      created_at: '2026-12-06T10:00:00',
      updated_at: T,
      deleted_at: null,
    },
  ],
  instruction_components: [
    { instruction_id: 1, component_id: 1, quantity: 1, updated_at: T, deleted_at: null },
    { instruction_id: 1, component_id: 99, quantity: 2, updated_at: T, deleted_at: null },
    { instruction_id: 2, component_id: 2, quantity: 1, updated_at: T, deleted_at: null },
  ],
};

let repo: OfflineRepository;

beforeEach(async () => {
  const db = createTestDb();
  await migrate(db);
  await migrate(db); // druga migracja nic nie robi
  repo = createOfflineRepository(db);
});

const options = { serverUrl: SERVER, syncedAt: 1000 };

describe('zapis paczek', () => {
  it('pierwsze pobranie zapisuje katalog i stan paczki', async () => {
    await repo.applyCatalog(catalog(), options);
    const state = await repo.getPackage('catalog');
    expect(state).toMatchObject({
      name: 'catalog',
      serverUrl: SERVER,
      cursor: '2026-12-05T21:00:00',
      syncedAt: 1000,
      withImages: false,
      counts: { components: 3, devices: 1, device_trade_names: 1, device_eans: 1, device_components: 2, images: 0 },
    });
    expect(state!.bytes).toBeGreaterThan(0);
    expect((await repo.status()).instructions).toBeNull();
  });

  it('przyrost nadpisuje zmienione i usuwa wiersze z deleted_at', async () => {
    await repo.applyCatalog(catalog(), options);
    await repo.applyCatalog(
      {
        since: '2026-12-05T21:00:00',
        cursor: '2026-12-05T22:00:00',
        components: [
          component(1, { name: 'Timer NE555', updated_at: '2026-12-05T21:30:00' }),
          component(3, { deleted_at: '2026-12-05T21:10:00' }),
          component(4),
        ],
        devices: [],
        device_trade_names: [],
        device_eans: [],
        device_components: [
          { device_id: 7, component_id: 2, quantity: 3, updated_at: T, deleted_at: '2026-12-05T21:10:00' },
        ],
        images: null,
      },
      { serverUrl: SERVER, syncedAt: 2000 },
    );
    const page = await repo.listComponents({ limit: 10, offset: 0 });
    expect(page.items.map((c) => [c.id, c.name])).toEqual([
      [1, 'Timer NE555'],
      [2, 'Stabilizator'],
      [4, 'Komponent 4'],
    ]);
    const state = await repo.getPackage('catalog');
    expect(state).toMatchObject({ cursor: '2026-12-05T22:00:00', syncedAt: 2000 });
    expect(state!.counts.device_components).toBe(1);
  });

  it('ponowne pełne pobranie zastępuje całość', async () => {
    await repo.applyCatalog(catalog(), options);
    await repo.applyCatalog(catalog({ components: [component(5)], device_components: [] }), options);
    const page = await repo.listComponents({ limit: 10, offset: 0 });
    expect(page.items.map((c) => c.id)).toEqual([5]);
  });

  it('zapisuje zdjęcia jako data URI', async () => {
    await repo.applyCatalog(
      catalog({
        images: [
          {
            id: 3,
            item_type: 'component',
            item_id: 1,
            mime_type: 'image/png',
            data_base64: 'AAAA',
            source_url: null,
            author: 'Jan',
            license: 'CC-BY',
            created_at: T,
            updated_at: T,
            deleted_at: null,
          },
        ],
      }),
      options,
    );
    expect((await repo.getPackage('catalog'))!.withImages).toBe(true);
    expect(await repo.images('component', 1)).toEqual([
      { id: 3, mime_type: 'image/png', uri: 'data:image/png;base64,AAAA', author: 'Jan', license: 'CC-BY', source_url: null },
    ]);
    expect(await repo.images('device', 1)).toEqual([]);
  });

  it('usuwa paczkę razem ze stanem', async () => {
    await repo.applyCatalog(catalog(), options);
    await repo.applyInstructions(instructions, options);
    await repo.removePackage('catalog');
    expect(await repo.getPackage('catalog')).toBeNull();
    expect((await repo.listComponents({ limit: 10, offset: 0 })).total).toBe(0);
    expect((await repo.getPackage('instructions'))!.counts).toEqual({ instructions: 2, instruction_components: 3 });
  });
});

describe('odczyt katalogu', () => {
  beforeEach(async () => {
    await repo.applyCatalog(catalog(), options);
    await repo.applyInstructions(instructions, options);
  });

  it('szuka komponentów po oznaczeniu i nazwie, bez wielkości liter', async () => {
    expect((await repo.listComponents({ q: 'ne5', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([1]);
    expect((await repo.listComponents({ q: 'stabil', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([2]);
  });

  it('traktuje % i _ w wyszukiwaniu dosłownie', async () => {
    expect((await repo.listComponents({ q: '_100%', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([3]);
    expect((await repo.listComponents({ q: '%', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([3]);
  });

  it('filtruje po kategorii i minimalnej randze, stronicuje', async () => {
    expect((await repo.listComponents({ category: 'układ czasowy', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([1]);
    expect((await repo.listComponents({ trust: 'confirmed', limit: 10, offset: 0 })).items.map((c) => c.id)).toEqual([2]);
    const page = await repo.listComponents({ limit: 2, offset: 2 });
    expect(page).toMatchObject({ total: 3, limit: 2, offset: 2 });
    expect(page.items.map((c) => c.id)).toEqual([3]);
  });

  it('zwraca kategorie alfabetycznie', async () => {
    expect(await repo.componentCategories()).toEqual(['stabilizator', 'układ czasowy']);
  });

  it('szuka urządzeń po modelu, nazwie handlowej i dokładnym EAN', async () => {
    for (const q of ['archer', 'TP-Link Archer', 'AC1750', '5901234123457']) {
      expect((await repo.listDevices({ q, limit: 10, offset: 0 })).items.map((d) => d.id)).toEqual([7]);
    }
    expect((await repo.listDevices({ q: '590123', limit: 10, offset: 0 })).total).toBe(0);
  });

  it('składa szczegóły komponentu i urządzenia jak serwer', async () => {
    const c = await repo.getComponent(2);
    expect(c).toMatchObject({ id: 2, trust_rank: 'trusted', docs: [] });
    expect(c!.devices).toEqual([
      { id: 7, manufacturer: 'TP-Link', model: 'Archer C7', category: 'router', trust_points: 12, trust_rank: 'confirmed', quantity: 3 },
    ]);
    const d = await repo.getDevice(7);
    expect(d!.docs).toEqual([{ source: 'manufacturer', url: 'https://tp-link.com/doc' }]);
    expect(d!.trade_names).toEqual([{ id: 1, trade_name: 'AC1750 Router' }]);
    expect(d!.eans).toEqual([{ id: 1, ean: '5901234123457' }]);
    expect(d!.components.map((x) => [x.part_number, x.quantity])).toEqual([
      ['LM317', 3],
      ['NE555', 1],
    ]);
    expect(await repo.getComponent(404)).toBeNull();
  });

  it('listuje instrukcje od najnowszej, z filtrem po komponencie', async () => {
    const page = await repo.listInstructions({ limit: 10, offset: 0 });
    expect(page.items.map((i) => [i.id, i.component_count, i.author])).toEqual([
      [2, 1, { id: 3, username: '' }],
      [1, 2, { id: 2, username: '' }],
    ]);
    expect((await repo.listInstructions({ componentId: 1, limit: 10, offset: 0 })).items.map((i) => i.id)).toEqual([1]);
    expect((await repo.listInstructions({ q: 'migacz', limit: 10, offset: 0 })).items.map((i) => i.id)).toEqual([1]);
  });

  it('instrukcja: komponent spoza katalogu dostaje oznaczenie #id', async () => {
    const ins = await repo.getInstruction(1);
    expect(ins).toMatchObject({ id: 1, title: 'Migacz LED', content: '## Kroki', images: [] });
    expect(ins!.components).toEqual([
      { component_id: 1, part_number: 'NE555', name: 'Timer', quantity: 1 },
      { component_id: 99, part_number: '#99', name: '', quantity: 2 },
    ]);
  });
});

describe('syncPackage', () => {
  function fakeFetcher(responses: unknown[]) {
    const calls: { path: string; query: Record<string, unknown> }[] = [];
    const fetcher: SyncFetcher = async <R,>(path: string, query: Record<string, string | boolean | null>) => {
      calls.push({ path, query });
      return responses.shift() as R;
    };
    return { fetcher, calls };
  }

  it('najpierw pobiera całość, potem przyrost od zapisanego cursor', async () => {
    const second = catalog({ since: '2026-12-05T21:00:00', cursor: '2026-12-05T22:00:00', components: [], devices: [], device_trade_names: [], device_eans: [], device_components: [] });
    const { fetcher, calls } = fakeFetcher([catalog(), second]);
    expect(await syncPackage(repo, fetcher, { name: 'catalog', serverUrl: SERVER, now: 1 })).toBe(true);
    expect(await syncPackage(repo, fetcher, { name: 'catalog', serverUrl: SERVER, now: 2 })).toBe(false);
    expect(calls).toEqual([
      { path: '/api/sync/catalog', query: { since: null, images: false } },
      { path: '/api/sync/catalog', query: { since: '2026-12-05T21:00:00', images: false } },
    ]);
    // Przyrost nic nie usunął.
    expect((await repo.getPackage('catalog'))!.counts.components).toBe(3);
  });

  it('zmiana opcji zdjęć albo serwera pobiera całość', async () => {
    const { fetcher, calls } = fakeFetcher([catalog(), catalog({ images: [] }), catalog({ images: [] })]);
    await syncPackage(repo, fetcher, { name: 'catalog', serverUrl: SERVER });
    await syncPackage(repo, fetcher, { name: 'catalog', serverUrl: SERVER, withImages: true });
    await syncPackage(repo, fetcher, { name: 'catalog', serverUrl: 'http://inny:8000', withImages: true });
    expect(calls.map((c) => c.query)).toEqual([
      { since: null, images: false },
      { since: null, images: true },
      { since: null, images: true },
    ]);
  });

  it('pobiera instrukcje', async () => {
    const { fetcher, calls } = fakeFetcher([instructions]);
    await syncPackage(repo, fetcher, { name: 'instructions', serverUrl: SERVER, withImages: true });
    expect(calls).toEqual([{ path: '/api/sync/instructions', query: { since: null } }]);
    expect((await repo.getPackage('instructions'))!.withImages).toBe(false);
  });
});
