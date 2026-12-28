import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { photoPath } from './top14/visages.ts';

export type Db = DatabaseSync;
export type Params = Record<string, SQLInputValue> | SQLInputValue[];

const schemaPath = new URL('./schema.sql', import.meta.url);

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // node:sqlite active les clés étrangères par défaut : on les coupe le temps des migrations.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF;');
  migrate(db);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(readFileSync(schemaPath, 'utf8'));
  addColumns(db);
  db.function('photo_path', { deterministic: true }, (file, source) => photoPath(file as string | null, source as string | null));
  return db;
}

/**
 * Colonnes ajoutées après coup à des tables existantes : [table, colonne, définition SQL].
 * Ajoute une ligne ici au lieu de modifier un CREATE TABLE (les bases déjà créées seront mises à niveau).
 */
export const EXTRA_COLUMNS: [string, string, string][] = [
  ['users', 'suspended', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'suspended_reason', 'TEXT'],
  ['users', 'last_seen_at', 'TEXT'],
  ['users', 'role', "TEXT NOT NULL DEFAULT 'membre'"],
  ['users', 'permissions', "TEXT NOT NULL DEFAULT '[]'"],
  ['users', 'muted_until', 'TEXT'],
  ['users', 'muted_reason', 'TEXT'],
  ['users', 'chat_read_id', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'unavailable', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'photo_file', 'TEXT'],
  ['real_players', 'photo_credit', 'TEXT'],
  ['real_players', 'photo_source', 'TEXT'],
  ['real_players', 'source', 'TEXT'],
  ['real_players', 'edited', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'missing_since', 'TEXT'],
  ['real_players', 'wiki_page', 'TEXT'],
  ['real_players', 'photo_checked_at', 'TEXT'],
  ['real_players', 'birth_date', 'TEXT'],
  ['real_players', 'nation', 'TEXT'],
  ['real_players', 'caps', 'INTEGER'],
  ['real_players', 'under20', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'previous_club', 'TEXT'],
  ['real_players', 'arrived', 'INTEGER'],
  ['real_players', 'on_loan', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'season_tries', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'season_points', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_players', 'skill', 'REAL'],
  ['real_matches', 'edited', 'INTEGER NOT NULL DEFAULT 0'],
  ['gameweeks', 'edited', 'INTEGER NOT NULL DEFAULT 0'],
  ['real_match_stats', 'source', 'TEXT'],
  ['real_match_stats', 'started', 'INTEGER'],
  ['league_messages', 'reply_to_id', 'INTEGER'],
  ['league_messages', 'poll_id', 'INTEGER'],
  ['league_members', 'is_bot', 'INTEGER NOT NULL DEFAULT 0'],
  ['leagues', 'is_open', 'INTEGER NOT NULL DEFAULT 0'],
  ['leagues', 'mercato_hours', 'INTEGER NOT NULL DEFAULT 0'],
  ['leagues', 'mercato_deadline', 'TEXT'],
  ['weekly_lineups', 'auto', 'INTEGER NOT NULL DEFAULT 0'],
  ['league_members', 'badge_emoji', 'TEXT'],
  ['league_members', 'badge_color1', 'TEXT'],
  ['league_members', 'badge_color2', 'TEXT'],
  ['league_members', 'motto', 'TEXT'],
  ['real_matches', 'provisional', 'INTEGER NOT NULL DEFAULT 0'],
];

function addColumns(db: Db) {
  for (const [table, column, def] of EXTRA_COLUMNS) {
    const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  }
}

/** Met à niveau une base créée par une ancienne version (avant que les tables soient recréées). */
function migrate(db: Db) {
  const cols = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  const userCols = cols('users');
  // v0.3 : plus d'adresse e-mail, uniquement un nom d'utilisateur. La table est reconstruite
  // (clés étrangères coupées pendant l'opération pour ne rien effacer en cascade).
  if (userCols.includes('email')) {
    db.exec(`
      BEGIN;
      CREATE TABLE users_v3 (
        id                   INTEGER PRIMARY KEY,
        username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash        TEXT NOT NULL,
        accepted_terms_at    TEXT NOT NULL,
        token_version        INTEGER NOT NULL DEFAULT 0,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      INSERT INTO users_v3 (id, username, password_hash, accepted_terms_at, token_version, created_at)
        SELECT id, username, password_hash, accepted_terms_at, token_version, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_v3 RENAME TO users;
      DROP TABLE IF EXISTS password_resets;
      COMMIT;
    `);
  }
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
