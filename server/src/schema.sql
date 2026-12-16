-- Schéma Mon Brémus (SQLite). Exécuté à chaque démarrage : toutes les créations sont idempotentes.

CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  accepted_terms_at TEXT NOT NULL,
  token_version     INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS password_resets (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  used       INTEGER NOT NULL DEFAULT 0
);

-- Joueurs réels du Top 14 (communs à toutes les ligues)
CREATE TABLE IF NOT EXISTS real_players (
  id         INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name  TEXT NOT NULL,
  club       TEXT NOT NULL,
  position   TEXT NOT NULL CHECK (position IN ('PIL','TAL','2L','3L','DM','DO','CEN','AIL','ARR')),
  price      INTEGER NOT NULL DEFAULT 5 CHECK (price >= 1),
  active     INTEGER NOT NULL DEFAULT 1,
  UNIQUE (first_name, last_name, club)
);

-- Journées réelles du Top 14 (first_kickoff = coup d'envoi du 1er match = date limite des compos)
CREATE TABLE IF NOT EXISTS gameweeks (
  number        INTEGER PRIMARY KEY,
  label         TEXT NOT NULL,
  first_kickoff TEXT NOT NULL,
  closed_at     TEXT
);

-- Statistiques réelles par joueur et par journée (saisies par l'admin)
CREATE TABLE IF NOT EXISTS real_match_stats (
  id          INTEGER PRIMARY KEY,
  player_id   INTEGER NOT NULL REFERENCES real_players(id) ON DELETE CASCADE,
  gameweek    INTEGER NOT NULL REFERENCES gameweeks(number),
  minutes     INTEGER NOT NULL DEFAULT 0,
  rating      REAL NOT NULL DEFAULT 0 CHECK (rating >= 0 AND rating <= 10),
  tries       INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  penalties   INTEGER NOT NULL DEFAULT 0,
  drop_goals  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (player_id, gameweek)
);

CREATE TABLE IF NOT EXISTS leagues (
  id               INTEGER PRIMARY KEY,
  name             TEXT NOT NULL,
  invite_code      TEXT NOT NULL UNIQUE,
  owner_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status           TEXT NOT NULL DEFAULT 'mercato' CHECK (status IN ('mercato','season','finished')),
  max_members      INTEGER NOT NULL DEFAULT 8,
  budget           INTEGER NOT NULL DEFAULT 500,
  cards_per_season INTEGER NOT NULL DEFAULT 2,
  mercato_round    INTEGER NOT NULL DEFAULT 1,
  start_gameweek   INTEGER,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Un manager dans une ligue. user_id passe à NULL si le compte est supprimé :
-- l'équipe reste pour préserver le calendrier et le classement de la ligue.
CREATE TABLE IF NOT EXISTS league_members (
  id               INTEGER PRIMARY KEY,
  league_id        INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  team_name        TEXT NOT NULL,
  budget_remaining INTEGER NOT NULL,
  joined_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (league_id, user_id)
);

-- Effectifs : un joueur réel n'appartient qu'à un seul manager par ligue
CREATE TABLE IF NOT EXISTS league_rosters (
  id          INTEGER PRIMARY KEY,
  league_id   INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  member_id   INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  player_id   INTEGER NOT NULL REFERENCES real_players(id),
  price       INTEGER NOT NULL,
  acquired_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (league_id, player_id)
);

-- Enchères secrètes du mercato à l'aveugle
CREATE TABLE IF NOT EXISTS mercato_bids (
  id         INTEGER PRIMARY KEY,
  league_id  INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  member_id  INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  player_id  INTEGER NOT NULL REFERENCES real_players(id),
  amount     INTEGER NOT NULL CHECK (amount >= 1),
  round      INTEGER NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','won','lost')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (member_id, player_id, round)
);

-- Compositions : slots = JSON {"1": idJoueur, ..., "23": idJoueur}
CREATE TABLE IF NOT EXISTS weekly_lineups (
  id          INTEGER PRIMARY KEY,
  league_id   INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  member_id   INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  gameweek    INTEGER NOT NULL REFERENCES gameweeks(number),
  slots       TEXT NOT NULL DEFAULT '{}',
  card        TEXT CHECK (card IN ('chistera','bus','carton_orange','coaching_50','troisieme_mi_temps')),
  card_status TEXT CHECK (card_status IN ('played','cancelled')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (member_id, gameweek)
);

-- Calendrier des confrontations 1 contre 1 de la ligue
CREATE TABLE IF NOT EXISTS league_fixtures (
  id             INTEGER PRIMARY KEY,
  league_id      INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  round          INTEGER NOT NULL,
  gameweek       INTEGER NOT NULL REFERENCES gameweeks(number),
  home_member_id INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  away_member_id INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  status         TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','played')),
  home_score     INTEGER,
  away_score     INTEGER,
  home_tries     INTEGER,
  away_tries     INTEGER,
  home_points    INTEGER,
  away_points    INTEGER,
  details        TEXT,
  played_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_members_user ON league_members(user_id);
CREATE INDEX IF NOT EXISTS idx_rosters_member ON league_rosters(member_id);
CREATE INDEX IF NOT EXISTS idx_bids_league_round ON mercato_bids(league_id, round, status);
CREATE INDEX IF NOT EXISTS idx_fixtures_league ON league_fixtures(league_id, gameweek);
CREATE INDEX IF NOT EXISTS idx_stats_gameweek ON real_match_stats(gameweek);

-- « Le Comptoir » : messages des managers + fil d'actu automatique (kind = 'system').
-- ref (facultatif) identifie un message automatique pour le mettre à jour au lieu de le dupliquer.
CREATE TABLE IF NOT EXISTS league_messages (
  id         INTEGER PRIMARY KEY,
  league_id  INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  member_id  INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  kind       TEXT NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat','system')),
  body       TEXT NOT NULL,
  ref        TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (league_id, ref)
);
CREATE INDEX IF NOT EXISTS idx_messages_league ON league_messages(league_id, id);
