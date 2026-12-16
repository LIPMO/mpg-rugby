import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';

test('migration v0.3 : les comptes avec e-mail passent au nom d’utilisateur sans rien perdre', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'bremus-')), 'ancienne.db');
  // Base « v0.2 » : table users avec e-mail + password_resets.
  const old = new DatabaseSync(path);
  old.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, accepted_terms_at TEXT NOT NULL, token_version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE TABLE password_resets (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE leagues (id INTEGER PRIMARY KEY, name TEXT NOT NULL, invite_code TEXT NOT NULL UNIQUE,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL);
    INSERT INTO users (id, email, username, password_hash, accepted_terms_at, token_version) VALUES (7, 'a@b.fr', 'alice', 'h', 'x', 3);
    INSERT INTO leagues (id, name, invite_code, owner_id) VALUES (1, 'Ligue', 'ABCDEF', 7);
  `);
  old.close();

  const db = openDb(path);
  const cols = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
  assert.ok(!cols.includes('email'));
  assert.ok(cols.includes('must_change_password'));
  assert.deepEqual({ ...(db.prepare('SELECT id, username, token_version FROM users').get() as object) }, { id: 7, username: 'alice', token_version: 3 });
  assert.equal((db.prepare('SELECT owner_id FROM leagues WHERE id = 1').get() as { owner_id: number }).owner_id, 7, 'la ligue garde son président');
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'password_resets'").get(), undefined);
  // Les clés étrangères pointent toujours vers la bonne table.
  db.exec('DELETE FROM users WHERE id = 7');
  assert.equal((db.prepare('SELECT owner_id FROM leagues WHERE id = 1').get() as { owner_id: number | null }).owner_id, null);
  db.close();
});
