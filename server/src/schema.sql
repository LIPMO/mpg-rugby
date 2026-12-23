-- Schéma Mon Brémus (SQLite). Exécuté à chaque démarrage : toutes les créations sont idempotentes.

-- Comptes : un nom d'utilisateur + un mot de passe, aucune adresse e-mail.
-- Mot de passe oublié → l'admin du serveur donne un mot de passe provisoire (must_change_password = 1).
CREATE TABLE IF NOT EXISTS users (
  id                   INTEGER PRIMARY KEY,
  username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash        TEXT NOT NULL,
  accepted_terms_at    TEXT NOT NULL,
  token_version        INTEGER NOT NULL DEFAULT 0,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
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

-- v0.4 Social : réactions emoji sur les messages du Comptoir (une de chaque emoji par manager).
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id INTEGER NOT NULL REFERENCES league_messages(id) ON DELETE CASCADE,
  member_id  INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (message_id, member_id, emoji)
);

-- v0.4 Social : sondages du Comptoir (options = tableau JSON de libellés), un vote par manager.
CREATE TABLE IF NOT EXISTS league_polls (
  id         INTEGER PRIMARY KEY,
  league_id  INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  member_id  INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  question   TEXT NOT NULL,
  options    TEXT NOT NULL,
  closed_at  TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS poll_votes (
  poll_id      INTEGER NOT NULL REFERENCES league_polls(id) ON DELETE CASCADE,
  member_id    INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL,
  PRIMARY KEY (poll_id, member_id)
);

-- v0.4 Succès débloqués par les managers (calculés à la clôture des journées).
CREATE TABLE IF NOT EXISTS member_badges (
  member_id INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  badge     TEXT NOT NULL,
  gameweek  INTEGER,
  earned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_id, badge)
);
CREATE INDEX IF NOT EXISTS idx_member_badges_league ON member_badges(league_id);

-- ===== v0.4 Mercato & échanges =====

-- Notifications privées d'un utilisateur (centre de notifications de l'appli).
-- Alimentée par services/notifications.ts → notifyUser(db, userId, { leagueId, kind, title, body, link }).
--   kind    : type libre ('wishlist_free', 'trade_offer', 'trade_accepted', 'trade_refused', ...)
--   link    : route de l'appli à ouvrir (ex. '/league/3?tab=mercato'), facultatif
--   read_at : NULL tant que la notification n'est pas lue
CREATE TABLE IF NOT EXISTS user_notifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  league_id  INTEGER REFERENCES leagues(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON user_notifications(user_id, read_at, id);

-- Liste de souhaits (favoris ⭐) d'un manager dans sa ligue
CREATE TABLE IF NOT EXISTS mercato_wishlist (
  member_id  INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  player_id  INTEGER NOT NULL REFERENCES real_players(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_wishlist_player ON mercato_wishlist(player_id);

-- Échanges entre managers. cash > 0 : le proposeur verse cash au destinataire ; cash < 0 : l'inverse.
CREATE TABLE IF NOT EXISTS trade_offers (
  id             INTEGER PRIMARY KEY,
  league_id      INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  from_member_id INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  to_member_id   INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  cash           INTEGER NOT NULL DEFAULT 0,
  message        TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','refused','cancelled','expired')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_trades_league ON trade_offers(league_id, status);

-- Joueurs d'un échange : from_member_id = manager qui cède le joueur
CREATE TABLE IF NOT EXISTS trade_offer_players (
  trade_id       INTEGER NOT NULL REFERENCES trade_offers(id) ON DELETE CASCADE,
  player_id      INTEGER NOT NULL REFERENCES real_players(id),
  from_member_id INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  PRIMARY KEY (trade_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_trade_players_player ON trade_offer_players(player_id);

-- Historique des transferts de la ligue.
--   kind = 'auction' (enchère gagnée, amount = prix payé), 'release' (libération, amount = remboursement),
--          'trade' (échange ; player_id NULL + amount = somme versée de from vers to)
CREATE TABLE IF NOT EXISTS transfer_log (
  id             INTEGER PRIMARY KEY,
  league_id      INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('auction','release','trade')),
  player_id      INTEGER REFERENCES real_players(id) ON DELETE SET NULL,
  from_member_id INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  to_member_id   INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  amount         INTEGER,
  trade_id       INTEGER REFERENCES trade_offers(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_transfer_log_league ON transfer_log(league_id, id);

-- Administration : journal des actions de l'admin (qui a fait quoi, quand).
CREATE TABLE IF NOT EXISTS admin_audit (
  id         INTEGER PRIMARY KEY,
  action     TEXT NOT NULL,
  target     TEXT,
  details    TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit(created_at);

-- Administration : réglages du serveur (annonce globale, mode maintenance…), valeur JSON.
CREATE TABLE IF NOT EXISTS admin_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- v0.4 Compo & matchs : modèles de compo (5 max par manager, nom unique) et réactions sur les matchs terminés.
CREATE TABLE IF NOT EXISTS lineup_templates (
  id         INTEGER PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  slots      TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (member_id, name)
);
CREATE TABLE IF NOT EXISTS fixture_reactions (
  id         INTEGER PRIMARY KEY,
  fixture_id INTEGER NOT NULL REFERENCES league_fixtures(id) ON DELETE CASCADE,
  member_id  INTEGER NOT NULL REFERENCES league_members(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (fixture_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_reactions_fixture ON fixture_reactions(fixture_id);

-- ===== v0.4 Stats & saisons =====
-- Palmarès : une ligne par saison terminée et archivée (« Nouvelle saison » lancée par le président).
--   standings = classement final (JSON), leaders / records = meilleurs joueurs et records de la saison (JSON).
--   Le champion est recopié en clair : il reste au palmarès même si l'équipe ou le compte disparaît.
CREATE TABLE IF NOT EXISTS season_archive (
  id                 INTEGER PRIMARY KEY,
  league_id          INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  season             INTEGER NOT NULL,
  champion_member_id INTEGER REFERENCES league_members(id) ON DELETE SET NULL,
  champion_team      TEXT,
  champion_username  TEXT,
  champion_points    INTEGER,
  start_gameweek     INTEGER,
  end_gameweek       INTEGER,
  standings          TEXT NOT NULL DEFAULT '[]',
  leaders            TEXT NOT NULL DEFAULT '{}',
  records            TEXT NOT NULL DEFAULT '{}',
  archived_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (league_id, season)
);
CREATE INDEX IF NOT EXISTS idx_season_archive_league ON season_archive(league_id, season);

-- Salon général (tous les comptes du serveur)
CREATE TABLE IF NOT EXISTS chat_messages (
  id          INTEGER PRIMARY KEY,
  room        TEXT NOT NULL DEFAULT 'general',
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  reply_to_id INTEGER,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  edited_at   TEXT,
  deleted_at  TEXT,
  deleted_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_chat_room ON chat_messages(room, id);
CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, created_at);

CREATE TABLE IF NOT EXISTS chat_reactions (
  message_id INTEGER NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS chat_reports (
  id           INTEGER PRIMARY KEY,
  message_id   INTEGER REFERENCES chat_messages(id) ON DELETE SET NULL,
  reporter_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  message_text TEXT NOT NULL,
  reason       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  resolution   TEXT,
  resolved_by  TEXT,
  resolved_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_reports_status ON chat_reports(status, id);

-- Messages privés
CREATE TABLE IF NOT EXISTS direct_messages (
  id         INTEGER PRIMARY KEY,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(from_id, to_id, id);
CREATE INDEX IF NOT EXISTS idx_dm_to ON direct_messages(to_id, read_at);

-- Amis : demandes en attente, puis amitié (user_a < user_b)
CREATE TABLE IF NOT EXISTS friend_requests (
  id         INTEGER PRIMARY KEY,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (from_id, to_id)
);
CREATE TABLE IF NOT EXISTS friendships (
  user_a     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (blocker_id, blocked_id)
);

-- Journal de tout ce qui se passe sur le serveur
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY,
  type       TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin','modo','user','system')),
  actor_id   INTEGER,
  actor_name TEXT,
  action     TEXT NOT NULL,
  target     TEXT,
  details    TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_log_type ON audit_log(type, id);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON audit_log(actor_id, id);

-- ---------------------------------------------------------------- Top 14 réel
-- Matchs réels : horaires et scores (sources ouvertes). stats_source : 'moteur' (notes estimées depuis le score)
-- ou 'feuille' (feuille de match saisie).
CREATE TABLE IF NOT EXISTS real_matches (
  id           INTEGER PRIMARY KEY,
  season       TEXT NOT NULL,
  gameweek     INTEGER NOT NULL REFERENCES gameweeks(number) ON DELETE CASCADE,
  home         TEXT NOT NULL,
  away         TEXT NOT NULL,
  kickoff      TEXT,
  status       TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','finished','postponed')),
  home_score   INTEGER,
  away_score   INTEGER,
  home_tries   INTEGER,
  away_tries   INTEGER,
  stats_source TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (season, gameweek, home, away)
);
CREATE INDEX IF NOT EXISTS idx_real_matches_gw ON real_matches (gameweek);

-- ---------------------------------------------------------------- Assistants connectés (MCP)
CREATE TABLE IF NOT EXISTS mcp_clients (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Jetons : seules leurs empreintes sont gardées.
CREATE TABLE IF NOT EXISTS mcp_grants (
  id               INTEGER PRIMARY KEY,
  client_id        TEXT NOT NULL REFERENCES mcp_clients(id) ON DELETE CASCADE,
  key_print        TEXT NOT NULL,
  access_hash      TEXT NOT NULL UNIQUE,
  access_expires   TEXT NOT NULL,
  refresh_hash     TEXT NOT NULL UNIQUE,
  previous_refresh TEXT,
  rotated_at       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_used_at     TEXT
);

-- ---------------------------------------------------------------- Pronos, duels express et jeux de comptoir
CREATE TABLE IF NOT EXISTS pronos (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id   INTEGER NOT NULL REFERENCES real_matches(id) ON DELETE CASCADE,
  home_score INTEGER NOT NULL,
  away_score INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, match_id)
);
CREATE INDEX IF NOT EXISTS idx_pronos_match ON pronos (match_id);

CREATE TABLE IF NOT EXISTS express_duels (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level      TEXT NOT NULL CHECK (level IN ('facile','normal','costaud')),
  gameweek   INTEGER NOT NULL,
  squad      TEXT NOT NULL,
  bot        TEXT NOT NULL,
  slots      TEXT,
  card       TEXT,
  my_score   INTEGER,
  bot_score  INTEGER,
  outcome    TEXT CHECK (outcome IN ('victoire','nul','défaite')),
  points     INTEGER NOT NULL DEFAULT 0,
  result     TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  played_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_express_user ON express_duels (user_id, id);

-- Meilleur score du jour, par joueur et par jeu.
CREATE TABLE IF NOT EXISTS arcade_scores (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game       TEXT NOT NULL,
  day        TEXT NOT NULL,
  score      INTEGER NOT NULL,
  plays      INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, game, day)
);
CREATE INDEX IF NOT EXISTS idx_arcade_game ON arcade_scores (game, day, score);
