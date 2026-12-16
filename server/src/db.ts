import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type Db = DatabaseSync;
export type Params = Record<string, SQLInputValue> | SQLInputValue[];

const schemaPath = new URL('./schema.sql', import.meta.url);

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(schemaPath, 'utf8'));
  return db;
}

// Petits utilitaires typés autour de node:sqlite.
function bind(params?: Params): SQLInputValue[] | [Record<string, SQLInputValue>] {
  if (!params) return [];
  return Array.isArray(params) ? params : [params];
}

export function get<T>(db: Db, sql: string, params?: Params): T | undefined {
  return db.prepare(sql).get(...(bind(params) as SQLInputValue[])) as T | undefined;
}

export function all<T>(db: Db, sql: string, params?: Params): T[] {
  return db.prepare(sql).all(...(bind(params) as SQLInputValue[])) as T[];
}

export function run(db: Db, sql: string, params?: Params): { changes: number; lastId: number } {
  const r = db.prepare(sql).run(...(bind(params) as SQLInputValue[]));
  return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
}

/** Exécute fn dans une transaction (tout ou rien). */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
