/**
 * Minimalne typy wbudowanego modułu `node:sqlite` (Node 24), używanego tylko w testach.
 * Bez `@types/node`, żeby typy Node nie mieszały się z globalnymi typami React Native.
 */
declare module 'node:sqlite' {
  type Value = string | number | bigint | null | Uint8Array;
  class StatementSync {
    run(...params: Value[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: Value[]): unknown;
    all(...params: Value[]): unknown[];
  }
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
