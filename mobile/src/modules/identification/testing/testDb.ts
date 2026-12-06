/**
 * Prawdziwa baza SQLite w pamięci dla testów (`node:sqlite` z Node 24), opakowana w interfejs `SqlDb`.
 * Testy sprawdzają więc faktyczny SQL (schemat, CHECK, kaskady), a nie mocki.
 */
import { DatabaseSync } from 'node:sqlite';

import type { SqlDb, SqlValue } from '../storage/identificationDb';

export function createTestDb(): SqlDb & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    async execAsync(source) {
      raw.exec(source);
    },
    async runAsync(source, params: SqlValue[]) {
      const r = raw.prepare(source).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return raw.prepare(source).all(...params) as T[];
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      return (raw.prepare(source).get(...params) as T | undefined) ?? null;
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
