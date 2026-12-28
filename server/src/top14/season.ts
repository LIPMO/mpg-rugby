// La saison réelle : effectifs, calendrier et résultats. Lecture des sources puis enregistrement en base.
import { readFileSync } from 'node:fs';
import { all, type Db, get, run, tx } from '../db.ts';
import type { Position } from '../rules/constants.ts';
import { DEMO_CLUBS, isDemoName } from '../seed.ts';
import { nowIso } from '../services/leagues.ts';
import { findClub, foldName, SEASON, TOP14_CLUBS } from './clubs.ts';
import { type SportsEvent, sportsRound, wikiPages } from './sources.ts';
import { priceOf, skillOf } from './value.ts';
import { mergeSquads, parseResults, parseScorers, parseSquad, type SquadEntry } from './wikitext.ts';

export const ROUNDS = 26;
const DAY = 86_400_000;

export interface SeasonPlayer extends SquadEntry {
  tries: number;
  points: number;
}

export interface SeasonMatch {
  round: number;
  home: string;
  away: string;
  kickoff: string | null;
  status: 'scheduled' | 'live' | 'finished' | 'postponed';
  homeScore: number | null;
  awayScore: number | null;
  homeTries: number | null;
  awayTries: number | null;
  /** Date pas encore fixée par la Ligue. */
  provisional?: boolean;
}

export interface SeasonData {
  season: string;
  fetchedAt: string;
  players: SeasonPlayer[];
  matches: SeasonMatch[];
}

const SEASON_PAGE = `Championnat de France de rugby à XV ${SEASON}`;
const SEASON_PAGE_EN = `${SEASON.slice(0, 4)}–${SEASON.slice(-2)} Top 14 season`;

/** Photo de la saison embarquée avec le jeu : tout marche dès l'installation, même hors ligne. */
export function snapshot(): SeasonData {
  return JSON.parse(readFileSync(new URL('./saison.json', import.meta.url), 'utf8')) as SeasonData;
}

export async function fetchSquads(): Promise<{ players: SeasonPlayer[]; results: ReturnType<typeof parseResults>; clubs: string[] }> {
  const pages = await wikiPages([...TOP14_CLUBS.map((c) => c.page), SEASON_PAGE]);
  const squads = TOP14_CLUBS.map((club) => ({ club, players: parseSquad(pages.get(club.page) ?? '', SEASON) })).filter((s) => s.players.length >= 20);
  const production = new Map<string, { tries: number; points: number }>();
  try {
    const en = (await wikiPages([SEASON_PAGE_EN], 'en')).get(SEASON_PAGE_EN) ?? '';
    for (const s of [...parseScorers(en, 'Try scorers'), ...parseScorers(en, 'Points scorers')]) {
      const o = production.get(s.name) ?? { tries: 0, points: 0 };
      production.set(s.name, { tries: Math.max(o.tries, s.tries), points: Math.max(o.points, s.points) });
    }
  } catch {
    // classement des marqueurs indisponible : les cotes s'en passent
  }
  const players = mergeSquads(squads).map((p) => ({ ...p, ...(production.get(foldName(`${p.first} ${p.last}`)) ?? { tries: 0, points: 0 }) }));
  return { players, results: parseResults(pages.get(SEASON_PAGE) ?? ''), clubs: squads.map((s) => s.club.name) };
}

const DROPPED = /^(CANC|ABD|INTR)$/i;

/**
 * État d'un match d'après la source. Elle marque « CANC » toutes les journées dont l'horaire n'est pas encore fixé,
 * et change d'avis d'une heure à l'autre : un tel match reste à venir, sauf s'il n'a toujours pas de score un jour après.
 */
export function matchStatus(e: Omit<SportsEvent, 'round' | 'home' | 'away'>, now = Date.now()): SeasonMatch['status'] {
  if (/^(FT|AET|AP|PEN|Match Finished)$/i.test(e.status) && e.homeScore !== null && e.awayScore !== null) return 'finished';
  if (e.postponed || /^(PST|POST|Postponed)$/i.test(e.status)) return 'postponed';
  if (/^(1H|2H|HT|ET|BT|PT|LIVE|In Progress)$/i.test(e.status)) return 'live';
  return DROPPED.test(e.status) && e.kickoff && now - new Date(e.kickoff).getTime() > DAY ? 'postponed' : 'scheduled';
}

export async function fetchRounds(rounds: number[]): Promise<SeasonMatch[]> {
  const out: SeasonMatch[] = [];
  for (const r of rounds) {
    for (const e of await sportsRound(SEASON, r)) {
      const home = findClub(e.home);
      const away = findClub(e.away);
      if (!home || !away) continue;
      const status = matchStatus(e);
      out.push({
        round: r, home: home.name, away: away.name, kickoff: e.kickoff, status,
        homeScore: status === 'finished' || status === 'live' ? e.homeScore : null,
        awayScore: status === 'finished' || status === 'live' ? e.awayScore : null,
        homeTries: null, awayTries: null,
        provisional: status === 'scheduled' && DROPPED.test(e.status),
      });
    }
  }
  return out;
}

/** Complète les matchs avec les essais (et le score s'il manque) relevés journée par journée. */
export function mergeResults(matches: SeasonMatch[], results: ReturnType<typeof parseResults>, now = Date.now()): SeasonMatch[] {
  const key = (r: number, h: string, a: string) => `${r}|${h}|${a}`;
  const byKey = new Map(results.map((r) => [key(r.round, r.home, r.away), r]));
  return matches.map((m) => {
    const r = byKey.get(key(m.round, m.home, m.away));
    // Un « résultat » annoncé avant la fin du match est une erreur (ou une blague) sur la page.
    if (!r || (m.kickoff && new Date(m.kickoff).getTime() > now - 90 * 60_000)) return m;
    return { ...m, status: 'finished', homeScore: r.homeScore, awayScore: r.awayScore, homeTries: r.homeTries, awayTries: r.awayTries };
  });
}

// ---------------------------------------------------------------- Enregistrement des joueurs

interface PlayerRow {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  wiki_page: string | null;
  source: string | null;
  edited: number;
  active: number;
  missing_since: string | null;
}

/** Ligues qu'un changement de joueurs ou de calendrier casserait : saison lancée avec des joueurs fictifs. */
export function blockingLeagues(db: Db): number {
  return get<{ n: number }>(
    db,
    `SELECT COUNT(DISTINCT l.id) AS n FROM leagues l JOIN league_rosters r ON r.league_id = l.id JOIN real_players p ON p.id = r.player_id
      WHERE l.status = 'season' AND p.source IS NULL`,
  )!.n;
}

/** Retire les joueurs de démonstration ; dans les ligues encore au mercato, les mises et achats sont remboursés. */
function dropDemoPlayers(db: Db): { removed: number; leagues: number[] } {
  const demo = all<PlayerRow>(db, 'SELECT * FROM real_players WHERE source IS NULL AND edited = 0').filter((p) => isDemoName(p.first_name, p.last_name) && [...DEMO_CLUBS, 'Montauban'].includes(p.club));
  if (!demo.length) return { removed: 0, leagues: [] };
  const ids = demo.map((p) => p.id);
  const list = ids.join(',');
  const leagues = all<{ league_id: number }>(db, `SELECT DISTINCT league_id FROM league_rosters WHERE player_id IN (${list}) UNION SELECT DISTINCT league_id FROM mercato_bids WHERE player_id IN (${list})`).map((r) => r.league_id);
  for (const r of all<{ member_id: number; total: number }>(db, `SELECT member_id, SUM(price) AS total FROM league_rosters WHERE player_id IN (${list}) GROUP BY member_id`)) {
    run(db, 'UPDATE league_members SET budget_remaining = budget_remaining + ? WHERE id = ?', [r.total, r.member_id]);
  }
  run(db, `UPDATE trade_offers SET status = 'cancelled' WHERE status = 'pending' AND id IN (SELECT trade_id FROM trade_offer_players WHERE player_id IN (${list}))`);
  for (const t of ['trade_offer_players', 'league_rosters', 'mercato_bids', 'real_match_stats']) run(db, `DELETE FROM ${t} WHERE player_id IN (${list})`);
  run(db, `DELETE FROM real_players WHERE id IN (${list})`);
  return { removed: ids.length, leagues };
}

/**
 * Met à jour les joueurs d'après les effectifs lus. `clubs` : clubs dont la page a bien été lue
 * (les joueurs des autres clubs ne bougent pas). Un joueur absent n'est retiré qu'après 3 jours d'absence confirmée.
 */
export function applySquads(db: Db, players: SeasonPlayer[], clubs: string[], at = new Date()) {
  return tx(db, () => {
    const demo = blockingLeagues(db) ? { removed: 0, leagues: [] } : dropDemoPlayers(db);
    const rows = all<PlayerRow>(db, 'SELECT * FROM real_players');
    const byPage = new Map(rows.filter((r) => r.wiki_page).map((r) => [r.wiki_page!, r]));
    const byNameClub = new Map(rows.map((r) => [`${foldName(`${r.first_name} ${r.last_name}`)}|${r.club}`, r]));
    const seen = new Set<number>();
    let added = 0, updated = 0, moved = 0;
    for (const p of players) {
      const skill = skillOf(p, { tries: p.tries, points: p.points }, at);
      const price = priceOf(skill);
      const known = (p.page && byPage.get(p.page)) || byNameClub.get(`${foldName(`${p.first} ${p.last}`)}|${p.club}`);
      if (known && !seen.has(known.id)) {
        seen.add(known.id);
        if (known.club !== p.club && !known.edited) moved++;
        run(
          db,
          `UPDATE OR IGNORE real_players SET club = CASE WHEN edited = 1 THEN club ELSE ? END, position = CASE WHEN edited = 1 THEN position ELSE ? END,
             price = CASE WHEN edited = 1 THEN price ELSE ? END, wiki_page = ?, birth_date = ?, nation = ?, caps = ?, under20 = ?, previous_club = ?, arrived = ?,
             on_loan = ?, season_tries = ?, season_points = ?, skill = ?, source = COALESCE(source, 'wikipedia'), missing_since = NULL,
             active = CASE WHEN missing_since IS NOT NULL THEN 1 ELSE active END WHERE id = ?`,
          [p.club, p.position, price, p.page, p.birth, p.nation, p.caps, p.under20 ? 1 : 0, p.previousClub, p.arrived, p.onLoan ? 1 : 0, p.tries, p.points, skill, known.id],
        );
        updated++;
      } else if (!known) {
        const r = run(
          db,
          `INSERT OR IGNORE INTO real_players (first_name, last_name, club, position, price, wiki_page, birth_date, nation, caps, under20, previous_club, arrived, on_loan,
             season_tries, season_points, skill, source, unavailable) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'wikipedia', ?)`,
          [p.first, p.last, p.club, p.position, price, p.page, p.birth, p.nation, p.caps, p.under20 ? 1 : 0, p.previousClub, p.arrived, p.onLoan ? 1 : 0, p.tries, p.points, skill, p.injured ? 1 : 0],
        );
        added += r.changes;
      }
    }
    // Absents de l'effectif de leur club : notés, puis retirés du mercato si l'absence se confirme.
    let retired = 0;
    for (const r of rows) {
      if (r.source !== 'wikipedia' || !r.active || seen.has(r.id) || !clubs.includes(r.club) || r.edited) continue;
      if (!r.missing_since) run(db, 'UPDATE real_players SET missing_since = ? WHERE id = ?', [at.toISOString(), r.id]);
      else if (at.getTime() - new Date(r.missing_since).getTime() > 3 * DAY) {
        run(db, 'UPDATE real_players SET active = 0 WHERE id = ?', [r.id]);
        retired++;
      }
    }
    return { added, updated, moved, retired, demoRemoved: demo.removed, refundedLeagues: demo.leagues };
  });
}

// ---------------------------------------------------------------- Enregistrement du calendrier

/** Le calendrier réel remplace les dates de démonstration, sauf si une ligue joue déjà sur ces dates. */
export function canSwitchCalendar(db: Db): boolean {
  if (get(db, 'SELECT 1 FROM real_matches LIMIT 1')) return true;
  return !get(db, "SELECT 1 FROM league_fixtures WHERE status = 'scheduled' LIMIT 1");
}

export function applyMatches(db: Db, matches: SeasonMatch[]) {
  if (!matches.length || !canSwitchCalendar(db)) return { rounds: 0, changed: 0, finished: [] as number[] };
  return tx(db, () => {
    const rounds = [...new Set(matches.map((m) => m.round))];
    for (const r of rounds) {
      const kick = matches.filter((m) => m.round === r && m.kickoff && m.status !== 'postponed').map((m) => m.kickoff!).sort()[0];
      if (!kick) continue;
      const g = get<{ first_kickoff: string; closed_at: string | null; edited: number }>(db, 'SELECT first_kickoff, closed_at, edited FROM gameweeks WHERE number = ?', [r]);
      if (!g) run(db, 'INSERT INTO gameweeks (number, label, first_kickoff) VALUES (?, ?, ?)', [r, `Journée ${r}`, kick]);
      else {
        // Une fois la journée commencée, son horaire ne bouge plus : les compos restent verrouillées.
        const started = !!get(db, 'SELECT 1 FROM real_matches WHERE gameweek = ?', [r]) && (!!g.closed_at || g.first_kickoff <= nowIso());
        if (!started && !g.edited && g.first_kickoff !== kick) run(db, 'UPDATE gameweeks SET label = ?, first_kickoff = ? WHERE number = ?', [`Journée ${r}`, kick, r]);
      }
    }
    let changed = 0;
    const finished: number[] = [];
    for (const m of matches) {
      const old = get<{ id: number; edited: number; provisional: number; status: string; kickoff: string | null; home_score: number | null; away_score: number | null; home_tries: number | null; away_tries: number | null }>(
        db, 'SELECT * FROM real_matches WHERE season = ? AND gameweek = ? AND home = ? AND away = ?', [SEASON, m.round, m.home, m.away]);
      if (!old) {
        const r = run(
          db,
          `INSERT INTO real_matches (season, gameweek, home, away, kickoff, status, home_score, away_score, home_tries, away_tries, provisional) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [SEASON, m.round, m.home, m.away, m.kickoff, m.status, m.homeScore, m.awayScore, m.homeTries, m.awayTries, m.provisional ? 1 : 0],
        );
        changed++;
        if (m.status === 'finished') finished.push(r.lastId);
        continue;
      }
      // Match corrigé dans /admin : la source ne l'écrase plus.
      if (old.edited) continue;
      // Un match terminé ne redevient pas « à venir » si une source a du retard.
      const status = old.status === 'finished' && m.status !== 'finished' ? 'finished' : m.status;
      const next = {
        kickoff: m.kickoff ?? old.kickoff,
        status,
        hs: m.homeScore ?? old.home_score, as: m.awayScore ?? old.away_score,
        ht: m.homeTries ?? old.home_tries, at: m.awayTries ?? old.away_tries,
        provisional: status === 'scheduled' && m.provisional ? 1 : 0,
      };
      if (next.kickoff === old.kickoff && next.status === old.status && next.hs === old.home_score && next.as === old.away_score && next.ht === old.home_tries && next.at === old.away_tries && next.provisional === old.provisional) continue;
      run(
        db,
        `UPDATE real_matches SET kickoff = ?, status = ?, home_score = ?, away_score = ?, home_tries = ?, away_tries = ?, provisional = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        [next.kickoff, next.status, next.hs, next.as, next.ht, next.at, next.provisional, old.id],
      );
      changed++;
      if (next.status === 'finished' && (old.status !== 'finished' || next.hs !== old.home_score || next.as !== old.away_score || next.ht !== old.home_tries || next.at !== old.away_tries)) finished.push(old.id);
    }
    return { rounds: rounds.length, changed, finished };
  });
}

// ---------------------------------------------------------------- Classement réel

export interface RealRow {
  club: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  bonus: number;
  pointsFor: number;
  pointsAgainst: number;
  points: number;
  form: ('V' | 'N' | 'D')[];
}

/** Classement du Top 14 calculé depuis les résultats (victoire 4, nul 2, bonus offensif +3 essais, défensif ≤ 5 points). */
export function realTable(db: Db): RealRow[] {
  const table = new Map<string, RealRow>(TOP14_CLUBS.map((c) => [c.name, { club: c.name, played: 0, won: 0, drawn: 0, lost: 0, bonus: 0, pointsFor: 0, pointsAgainst: 0, points: 0, form: [] }]));
  const played = all<{ home: string; away: string; home_score: number; away_score: number; home_tries: number | null; away_tries: number | null }>(
    db, "SELECT * FROM real_matches WHERE season = ? AND status = 'finished' ORDER BY kickoff, id", [SEASON]);
  for (const m of played) {
    for (const [club, pf, pa, tf, ta] of [[m.home, m.home_score, m.away_score, m.home_tries, m.away_tries], [m.away, m.away_score, m.home_score, m.away_tries, m.home_tries]] as const) {
      const r = table.get(club);
      if (!r) continue;
      r.played++;
      r.pointsFor += pf;
      r.pointsAgainst += pa;
      const bonus = (tf !== null && ta !== null && tf - ta >= 3 && pf > pa ? 1 : 0) + (pf < pa && pa - pf <= 5 ? 1 : 0);
      r.bonus += bonus;
      if (pf > pa) { r.won++; r.points += 4; r.form.push('V'); } else if (pf === pa) { r.drawn++; r.points += 2; r.form.push('N'); } else { r.lost++; r.form.push('D'); }
      r.points += bonus;
    }
  }
  return [...table.values()]
    .map((r) => ({ ...r, form: r.form.slice(-5) }))
    .sort((a, b) => b.points - a.points || b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst) || b.pointsFor - a.pointsFor || a.club.localeCompare(b.club));
}
