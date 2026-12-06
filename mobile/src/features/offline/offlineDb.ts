/**
 * Pobrane paczki (katalog i instrukcje) w lokalnym SQLite: zapis paczek z `/api/sync/*`
 * (całość albo przyrost od `cursor`, usunięcia przez `deleted_at`) i odczyt dla Katalogu offline.
 *
 * Osobny plik bazy (`offline.db`). Bez kluczy obcych: wiersze paczki przychodzą w dowolnej
 * kolejności, a instrukcje mogą wskazywać komponenty, których katalog nie jest pobrany.
 * Odczyty zwracają kształty odpowiedzi serwera (features/catalog/types), żeby ekrany katalogu
 * działały bez zmian w widokach.
 */
import type { Page } from '@/api/types';
import type { SqlDb, SqlValue } from '@/modules/identification/storage/identificationDb';
import type { TrustRank } from '@/ui/trust';

import type {
  ComponentDetail,
  ComponentDevice,
  ComponentOut,
  DeviceComponent,
  DeviceDetail,
  DeviceOut,
  InstructionOut,
  InstructionSummary,
} from '@/features/catalog/types';

import { dataUri, docLinks, likePattern, TRUST_MIN_POINTS } from './logic';
import type { CatalogSync, InstructionsSync, LocalImage, PackageName, PackageState } from './types';

export type { SqlDb, SqlValue };

// ---------- Schemat ----------

const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE off_components (
    id                   INTEGER PRIMARY KEY,
    part_number          TEXT NOT NULL,
    name                 TEXT NOT NULL,
    manufacturer         TEXT,
    category             TEXT,
    description          TEXT,
    manufacturer_doc_url TEXT,
    alldatasheet_url     TEXT,
    trust_points         INTEGER NOT NULL,
    trust_rank           TEXT NOT NULL,
    created_by           INTEGER NOT NULL,
    created_at           TEXT NOT NULL,
    updated_at           TEXT NOT NULL
  );
  CREATE INDEX idx_off_components_category ON off_components (category);

  CREATE TABLE off_devices (
    id                   INTEGER PRIMARY KEY,
    manufacturer         TEXT NOT NULL,
    model                TEXT NOT NULL,
    category             TEXT,
    description          TEXT,
    manufacturer_doc_url TEXT,
    trust_points         INTEGER NOT NULL,
    trust_rank           TEXT NOT NULL,
    created_by           INTEGER NOT NULL,
    created_at           TEXT NOT NULL,
    updated_at           TEXT NOT NULL
  );

  CREATE TABLE off_device_trade_names (
    id         INTEGER PRIMARY KEY,
    device_id  INTEGER NOT NULL,
    trade_name TEXT NOT NULL
  );
  CREATE INDEX idx_off_trade_names_device ON off_device_trade_names (device_id);

  CREATE TABLE off_device_eans (
    id        INTEGER PRIMARY KEY,
    device_id INTEGER NOT NULL,
    ean       TEXT NOT NULL
  );
  CREATE INDEX idx_off_eans_device ON off_device_eans (device_id);

  CREATE TABLE off_device_components (
    device_id    INTEGER NOT NULL,
    component_id INTEGER NOT NULL,
    quantity     INTEGER NOT NULL,
    PRIMARY KEY (device_id, component_id)
  );
  CREATE INDEX idx_off_device_components_component ON off_device_components (component_id);

  CREATE TABLE off_images (
    id          INTEGER PRIMARY KEY,
    item_type   TEXT NOT NULL CHECK (item_type IN ('component', 'device')),
    item_id     INTEGER NOT NULL,
    mime_type   TEXT NOT NULL,
    data_base64 TEXT NOT NULL,
    source_url  TEXT,
    author      TEXT,
    license     TEXT,
    created_at  TEXT NOT NULL
  );
  CREATE INDEX idx_off_images_item ON off_images (item_type, item_id);

  CREATE TABLE off_instructions (
    id         INTEGER PRIMARY KEY,
    title      TEXT NOT NULL,
    content    TEXT NOT NULL,
    author_id  INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE off_instruction_components (
    instruction_id INTEGER NOT NULL,
    component_id   INTEGER NOT NULL,
    quantity       INTEGER NOT NULL,
    PRIMARY KEY (instruction_id, component_id)
  );
  CREATE INDEX idx_off_instruction_components_component ON off_instruction_components (component_id);

  CREATE TABLE off_packages (
    name        TEXT PRIMARY KEY CHECK (name IN ('catalog', 'instructions')),
    server_url  TEXT NOT NULL,
    cursor      TEXT NOT NULL,
    synced_at   INTEGER NOT NULL,
    with_images INTEGER NOT NULL DEFAULT 0
  );
  `,
];

/** Wersjonowanie przez `PRAGMA user_version`: każda migracja wykonuje się raz, w transakcji. */
export async function migrate(db: SqlDb): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

// ---------- Tabele paczek ----------

type TableSpec = { table: string; key: readonly string[]; columns: readonly string[] };

const COMPONENT_COLUMNS = [
  'id',
  'part_number',
  'name',
  'manufacturer',
  'category',
  'description',
  'manufacturer_doc_url',
  'alldatasheet_url',
  'trust_points',
  'trust_rank',
  'created_by',
  'created_at',
  'updated_at',
] as const;

const DEVICE_COLUMNS = [
  'id',
  'manufacturer',
  'model',
  'category',
  'description',
  'manufacturer_doc_url',
  'trust_points',
  'trust_rank',
  'created_by',
  'created_at',
  'updated_at',
] as const;

/** Klucz = nazwa listy w odpowiedzi `/api/sync/*`. */
const TABLES = {
  components: { table: 'off_components', key: ['id'], columns: COMPONENT_COLUMNS },
  devices: { table: 'off_devices', key: ['id'], columns: DEVICE_COLUMNS },
  device_trade_names: { table: 'off_device_trade_names', key: ['id'], columns: ['id', 'device_id', 'trade_name'] },
  device_eans: { table: 'off_device_eans', key: ['id'], columns: ['id', 'device_id', 'ean'] },
  device_components: {
    table: 'off_device_components',
    key: ['device_id', 'component_id'],
    columns: ['device_id', 'component_id', 'quantity'],
  },
  images: {
    table: 'off_images',
    key: ['id'],
    columns: ['id', 'item_type', 'item_id', 'mime_type', 'data_base64', 'source_url', 'author', 'license', 'created_at'],
  },
  instructions: {
    table: 'off_instructions',
    key: ['id'],
    columns: ['id', 'title', 'content', 'author_id', 'created_at', 'updated_at'],
  },
  instruction_components: {
    table: 'off_instruction_components',
    key: ['instruction_id', 'component_id'],
    columns: ['instruction_id', 'component_id', 'quantity'],
  },
} satisfies Record<string, TableSpec>;

type TableName = keyof typeof TABLES;

const PACKAGE_TABLES: Record<PackageName, readonly TableName[]> = {
  catalog: ['components', 'devices', 'device_trade_names', 'device_eans', 'device_components', 'images'],
  instructions: ['instructions', 'instruction_components'],
};

type Row = Record<string, unknown> & { deleted_at: string | null };

function sqlValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return String(value);
}

async function applyRows(db: SqlDb, spec: TableSpec, rows: readonly Row[]): Promise<void> {
  const where = spec.key.map((k) => `${k} = ?`).join(' AND ');
  const insert = `INSERT OR REPLACE INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${spec.columns
    .map(() => '?')
    .join(', ')})`;
  for (const row of rows) {
    if (row.deleted_at) {
      await db.runAsync(`DELETE FROM ${spec.table} WHERE ${where}`, spec.key.map((k) => sqlValue(row[k])));
    } else {
      await db.runAsync(insert, spec.columns.map((c) => sqlValue(row[c])));
    }
  }
}

/** Przybliżony rozmiar danych tabeli: suma długości wartości w bajtach. */
function sizeSql(spec: TableSpec): string {
  const sum = spec.columns.map((c) => `IFNULL(LENGTH(CAST(${c} AS BLOB)), 0)`).join(' + ');
  return `SELECT COUNT(*) AS n, IFNULL(SUM(${sum}), 0) AS bytes FROM ${spec.table}`;
}

// ---------- Rekordy ----------

type ComponentRow = Omit<ComponentOut, 'trust_rank'> & { trust_rank: string };
type DeviceRow = Omit<DeviceOut, 'trust_rank'> & { trust_rank: string };

type PackageRow = { name: PackageName; server_url: string; cursor: string; synced_at: number; with_images: number };

type ImageRow = {
  id: number;
  mime_type: string;
  data_base64: string;
  author: string | null;
  license: string | null;
  source_url: string | null;
};

function rank(value: string): TrustRank {
  return value === 'confirmed' || value === 'trusted' || value === 'verified' ? value : 'new';
}

function toComponent(row: ComponentRow): ComponentOut {
  return { ...row, trust_rank: rank(row.trust_rank) };
}

function toDevice(row: DeviceRow): DeviceOut {
  return { ...row, trust_rank: rank(row.trust_rank) };
}

export type ComponentQuery = { q?: string; category?: string; trust?: '' | TrustRank; limit: number; offset: number };
export type ListQuery = { q?: string; limit: number; offset: number };
export type InstructionQuery = ListQuery & { componentId?: number | null };

export type ApplyOptions = { serverUrl: string; syncedAt: number };

// ---------- Repozytorium ----------

export type OfflineRepository = ReturnType<typeof createOfflineRepository>;

export function createOfflineRepository(db: SqlDb) {
  async function page<T>(select: string, from: string, params: SqlValue[], limit: number, offset: number) {
    const total = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, params);
    const items = await db.getAllAsync<T>(`${select} ${from} LIMIT ? OFFSET ?`, [...params, limit, offset]);
    return { items, total: total?.n ?? 0, limit, offset };
  }

  async function clearTables(name: PackageName): Promise<void> {
    for (const table of PACKAGE_TABLES[name]) await db.runAsync(`DELETE FROM ${TABLES[table].table}`, []);
  }

  async function savePackage(
    name: PackageName,
    cursor: string,
    withImages: boolean,
    { serverUrl, syncedAt }: ApplyOptions,
  ): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO off_packages (name, server_url, cursor, synced_at, with_images) VALUES (?, ?, ?, ?, ?)`,
      [name, serverUrl, cursor, syncedAt, withImages ? 1 : 0],
    );
  }

  async function packageState(row: PackageRow): Promise<PackageState> {
    const counts: Record<string, number> = {};
    let bytes = 0;
    for (const table of PACKAGE_TABLES[row.name]) {
      const size = await db.getFirstAsync<{ n: number; bytes: number }>(sizeSql(TABLES[table]), []);
      counts[table] = size?.n ?? 0;
      bytes += size?.bytes ?? 0;
    }
    return {
      name: row.name,
      serverUrl: row.server_url,
      cursor: row.cursor,
      syncedAt: row.synced_at,
      withImages: row.with_images === 1,
      counts,
      bytes,
    };
  }

  async function getPackage(name: PackageName): Promise<PackageState | null> {
    const row = await db.getFirstAsync<PackageRow>('SELECT * FROM off_packages WHERE name = ?', [name]);
    return row ? packageState(row) : null;
  }

  return {
    getPackage,

    /** Stan obu paczek (`null`, gdy nie pobrano). */
    async status(): Promise<Record<PackageName, PackageState | null>> {
      return { catalog: await getPackage('catalog'), instructions: await getPackage('instructions') };
    },

    /**
     * Zapis paczki katalogu w jednej transakcji. Pierwsze pobranie (`since` = null) zastępuje
     * całość; przyrost nadpisuje zmienione wiersze i usuwa te z `deleted_at`.
     */
    async applyCatalog(payload: CatalogSync, options: ApplyOptions): Promise<void> {
      const withImages = payload.images !== null;
      await db.withTransactionAsync(async () => {
        if (payload.since === null) await clearTables('catalog');
        await applyRows(db, TABLES.components, payload.components);
        await applyRows(db, TABLES.devices, payload.devices);
        await applyRows(db, TABLES.device_trade_names, payload.device_trade_names);
        await applyRows(db, TABLES.device_eans, payload.device_eans);
        await applyRows(db, TABLES.device_components, payload.device_components);
        if (payload.images) await applyRows(db, TABLES.images, payload.images);
        await savePackage('catalog', payload.cursor, withImages, options);
      });
    },

    async applyInstructions(payload: InstructionsSync, options: ApplyOptions): Promise<void> {
      await db.withTransactionAsync(async () => {
        if (payload.since === null) await clearTables('instructions');
        await applyRows(db, TABLES.instructions, payload.instructions);
        await applyRows(db, TABLES.instruction_components, payload.instruction_components);
        await savePackage('instructions', payload.cursor, false, options);
      });
    },

    async removePackage(name: PackageName): Promise<void> {
      await db.withTransactionAsync(async () => {
        await clearTables(name);
        await db.runAsync('DELETE FROM off_packages WHERE name = ?', [name]);
      });
    },

    // ----- Odczyt (kształty odpowiedzi serwera) -----

    /** Jak `GET /api/components`: `q` w oznaczeniu i nazwie, kategoria, minimalna ranga, po `id`. */
    async listComponents({ q, category, trust, limit, offset }: ComponentQuery): Promise<Page<ComponentOut>> {
      const where: string[] = [];
      const params: SqlValue[] = [];
      const term = q?.trim();
      if (term) {
        where.push(`(part_number LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\')`);
        params.push(likePattern(term), likePattern(term));
      }
      if (category?.trim()) {
        where.push('category = ?');
        params.push(category.trim());
      }
      if (trust) {
        where.push('trust_points >= ?');
        params.push(TRUST_MIN_POINTS[trust]);
      }
      const from = `FROM off_components${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`;
      const result = await page<ComponentRow>('SELECT *', `${from} ORDER BY id`, params, limit, offset);
      return { ...result, items: result.items.map(toComponent) };
    },

    async componentCategories(): Promise<string[]> {
      const rows = await db.getAllAsync<{ category: string }>(
        `SELECT DISTINCT category FROM off_components WHERE category IS NOT NULL AND category != '' ORDER BY category`,
        [],
      );
      return rows.map((r) => r.category);
    },

    /** Jak `GET /api/devices`: producent, model, „producent model”, nazwy handlowe, dokładny EAN. */
    async listDevices({ q, limit, offset }: ListQuery): Promise<Page<DeviceOut>> {
      const term = q?.trim();
      const params: SqlValue[] = [];
      let where = '';
      if (term) {
        const like = likePattern(term);
        where = ` WHERE manufacturer LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\'
          OR (manufacturer || ' ' || model) LIKE ? ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM off_device_trade_names t WHERE t.device_id = off_devices.id AND t.trade_name LIKE ? ESCAPE '\\')
          OR EXISTS (SELECT 1 FROM off_device_eans e WHERE e.device_id = off_devices.id AND e.ean = ?)`;
        params.push(like, like, like, like, term);
      }
      const result = await page<DeviceRow>('SELECT *', `FROM off_devices${where} ORDER BY id`, params, limit, offset);
      return { ...result, items: result.items.map(toDevice) };
    },

    async getComponent(id: number): Promise<ComponentDetail | null> {
      const row = await db.getFirstAsync<ComponentRow>('SELECT * FROM off_components WHERE id = ?', [id]);
      if (!row) return null;
      const devices = await db.getAllAsync<Omit<ComponentDevice, 'trust_rank'> & { trust_rank: string }>(
        `SELECT d.id, d.manufacturer, d.model, d.category, d.trust_points, d.trust_rank, dc.quantity
           FROM off_device_components dc JOIN off_devices d ON d.id = dc.device_id
          WHERE dc.component_id = ?
          ORDER BY d.manufacturer, d.model`,
        [id],
      );
      const component = toComponent(row);
      return {
        ...component,
        docs: docLinks(component.manufacturer_doc_url, component.alldatasheet_url),
        devices: devices.map((d) => ({ ...d, trust_rank: rank(d.trust_rank) })),
      };
    },

    async getDevice(id: number): Promise<DeviceDetail | null> {
      const row = await db.getFirstAsync<DeviceRow>('SELECT * FROM off_devices WHERE id = ?', [id]);
      if (!row) return null;
      const tradeNames = await db.getAllAsync<{ id: number; trade_name: string }>(
        'SELECT id, trade_name FROM off_device_trade_names WHERE device_id = ? ORDER BY trade_name',
        [id],
      );
      const eans = await db.getAllAsync<{ id: number; ean: string }>(
        'SELECT id, ean FROM off_device_eans WHERE device_id = ? ORDER BY ean',
        [id],
      );
      const components = await db.getAllAsync<Omit<DeviceComponent, 'trust_rank'> & { trust_rank: string }>(
        `SELECT c.id, c.part_number, c.name, c.manufacturer, c.category, c.trust_points, c.trust_rank, dc.quantity
           FROM off_device_components dc JOIN off_components c ON c.id = dc.component_id
          WHERE dc.device_id = ?
          ORDER BY c.part_number`,
        [id],
      );
      const device = toDevice(row);
      return {
        ...device,
        docs: docLinks(device.manufacturer_doc_url),
        trade_names: tradeNames,
        eans,
        components: components.map((c) => ({ ...c, trust_rank: rank(c.trust_rank) })),
      };
    },

    /**
     * Jak `GET /api/instructions`: `q` w tytule, filtr po komponencie, najnowsze pierwsze.
     * Paczka nie zawiera nicków autorów, więc `author.username` jest pusty.
     */
    async listInstructions({ q, componentId, limit, offset }: InstructionQuery): Promise<Page<InstructionSummary>> {
      const where: string[] = [];
      const params: SqlValue[] = [];
      const term = q?.trim();
      if (term) {
        where.push(`i.title LIKE ? ESCAPE '\\'`);
        params.push(likePattern(term));
      }
      if (componentId != null) {
        where.push('EXISTS (SELECT 1 FROM off_instruction_components x WHERE x.instruction_id = i.id AND x.component_id = ?)');
        params.push(componentId);
      }
      const from = `FROM off_instructions i${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`;
      const result = await page<{
        id: number;
        title: string;
        author_id: number;
        component_count: number;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT i.id, i.title, i.author_id, i.created_at, i.updated_at,
           (SELECT COUNT(*) FROM off_instruction_components ic WHERE ic.instruction_id = i.id) AS component_count`,
        `${from} ORDER BY i.created_at DESC, i.id DESC`,
        params,
        limit,
        offset,
      );
      return {
        ...result,
        items: result.items.map(({ author_id, ...rest }) => ({ ...rest, author: { id: author_id, username: '' } })),
      };
    },

    /** Instrukcja z paczki. Komponenty spoza pobranego katalogu mają oznaczenie `#id` i pustą nazwę. */
    async getInstruction(id: number): Promise<InstructionOut | null> {
      const row = await db.getFirstAsync<{
        id: number;
        title: string;
        content: string;
        author_id: number;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM off_instructions WHERE id = ?', [id]);
      if (!row) return null;
      const components = await db.getAllAsync<{
        component_id: number;
        part_number: string | null;
        name: string | null;
        quantity: number;
      }>(
        `SELECT ic.component_id, c.part_number, c.name, ic.quantity
           FROM off_instruction_components ic LEFT JOIN off_components c ON c.id = ic.component_id
          WHERE ic.instruction_id = ?
          ORDER BY c.part_number IS NULL, c.part_number, ic.component_id`,
        [id],
      );
      const { author_id, ...rest } = row;
      return {
        ...rest,
        author: { id: author_id, username: '' },
        components: components.map((c) => ({
          component_id: c.component_id,
          part_number: c.part_number ?? `#${c.component_id}`,
          name: c.name ?? '',
          quantity: c.quantity,
        })),
        images: [],
      };
    },

    /** Zdjęcia komponentu lub urządzenia z paczki (gdy pobrano je ze zdjęciami), od najstarszego. */
    async images(itemType: 'component' | 'device', itemId: number): Promise<LocalImage[]> {
      const rows = await db.getAllAsync<ImageRow>(
        `SELECT id, mime_type, data_base64, author, license, source_url
           FROM off_images WHERE item_type = ? AND item_id = ? ORDER BY id`,
        [itemType, itemId],
      );
      return rows.map(({ data_base64, ...rest }) => ({ ...rest, uri: dataUri(rest.mime_type, data_base64) }));
    },
  };
}
