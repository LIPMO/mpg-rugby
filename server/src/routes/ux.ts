// Expérience de l'appli : centre de notifications, recherche globale, prochaines échéances, calendrier.
import { z } from 'zod';
import { config } from '../config.ts';
import { all, get } from '../db.ts';
import { listInbox, markAllRead, markRead, unreadCount } from '../services/inbox.ts';
import { journal } from '../services/journal.ts';
import { type GameweekRow, type LeagueRow, nowIso, requireMembership } from '../services/leagues.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();

/** Minuscules sans accents, pour une recherche tolérante (« etcheverry » trouve « Etchéverry »). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export const register: RouteModule = (app, ctx) => {
  const { db } = ctx;

  // ---------- Écran planté : noté dans le journal de l'admin ----------
  app.post('/api/plantage', async (req) => {
    const user = ctx.currentUser(req);
    ctx.rateLimit(req, 'plantage', 10, 60 * 60_000);
    const body = z.object({ message: z.string().max(300), screen: z.string().max(120), version: z.string().max(40) }).parse(req.body);
    journal(db, { type: 'erreur', actor: { type: 'user', id: user.id, name: user.username }, action: 'Écran planté', target: body.screen, details: `${body.message} (${body.version})` });
    return { ok: true };
  });

  // ---------- Centre de notifications ----------
  app.get('/api/me/notifications', async (req) => {
    const user = ctx.currentUser(req);
    const q = z
      .object({
        limit: z.coerce.number().int().min(1).max(100).optional(),
        before: id.optional(),
        unread: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);
    return listInbox(db, user.id, { limit: q.limit, before: q.before, unreadOnly: q.unread === 'true' });
  });

  app.get('/api/me/notifications/unread-count', async (req) => ({ unread: unreadCount(db, ctx.currentUser(req).id) }));

  app.post('/api/me/notifications/read-all', async (req) => markAllRead(db, ctx.currentUser(req).id));

  app.post('/api/me/notifications/:id/read', async (req) => {
    const user = ctx.currentUser(req);
    const { id: notificationId } = z.object({ id }).parse(req.params);
    return markRead(db, user.id, notificationId);
  });

  // ---------- Recherche globale : joueurs du Top 14 + mes ligues ----------
  app.get('/api/search', async (req) => {
    const user = ctx.currentUser(req);
    ctx.rateLimit(req, 'search', 240, 60 * 1000);
    const q = z
      .object({
        q: z.string().max(60).default(''),
        leagueId: id.optional(),
      })
      .parse(req.query);
    const needle = fold(q.q);
    if (needle.length < 2) return { query: q.q, players: [], leagues: [] };
    const words = needle.split(/\s+/).filter(Boolean);
    const matches = (hay: string) => words.every((w) => hay.includes(w));

    const myLeagues = all<{ id: number; name: string; status: string; team_name: string }>(
      db,
      `SELECT l.id, l.name, l.status, m.team_name FROM leagues l JOIN league_members m ON m.league_id = l.id
        WHERE m.user_id = ? ORDER BY l.created_at DESC`,
      [user.id],
    );
    const leagues = myLeagues.filter((l) => matches(fold(`${l.name} ${l.team_name}`))).slice(0, 10);

    // Ligue de référence pour afficher le propriétaire du joueur (et ouvrir sa fiche).
    const refLeagueId = q.leagueId ?? myLeagues[0]?.id ?? null;
    if (q.leagueId) requireMembership(db, user.id, q.leagueId);

    const players = all<{ id: number; first_name: string; last_name: string; club: string; position: string; price: number; photo: string | null; owner_team: string | null }>(
      db,
      `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.price, photo_path(p.photo_file, p.photo_source) AS photo,
              (SELECT m.team_name FROM league_rosters r JOIN league_members m ON m.id = r.member_id
                WHERE r.league_id = ? AND r.player_id = p.id) AS owner_team
         FROM real_players p WHERE p.active = 1 ORDER BY p.last_name, p.first_name`,
      [refLeagueId ?? -1],
    )
      .filter((p) => matches(fold(`${p.first_name} ${p.last_name} ${p.club}`)))
      .slice(0, 30);

    return { query: q.q, leagueId: refLeagueId, players, leagues };
  });

  // ---------- Prochaines échéances (carte de l'accueil) ----------
  app.get('/api/me/deadlines', async (req) => {
    const user = ctx.currentUser(req);
    const now = nowIso();
    const leagues = all<LeagueRow & { member_id: number } & Record<string, unknown>>(
      db,
      `SELECT l.*, m.id AS member_id FROM leagues l JOIN league_members m ON m.league_id = l.id
        WHERE m.user_id = ? AND l.status <> 'finished'`,
      [user.id],
    );
    const deadlines: { kind: 'lineup' | 'mercato' | 'close'; leagueId: number; leagueName: string; at: string; title: string; gameweek?: number; link: string }[] = [];
    for (const l of leagues) {
      if (l.status === 'season') {
        const next = get<{ gameweek: number; first_kickoff: string; lineup: number }>(
          db,
          `SELECT f.gameweek, g.first_kickoff,
                  EXISTS (SELECT 1 FROM weekly_lineups w WHERE w.member_id = ? AND w.gameweek = f.gameweek) AS lineup
             FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
            WHERE f.league_id = ? AND f.status = 'scheduled' AND g.first_kickoff > ? AND (f.home_member_id = ? OR f.away_member_id = ?)
            ORDER BY f.gameweek LIMIT 1`,
          [l.member_id, l.id, now, l.member_id, l.member_id],
        );
        if (next) {
          deadlines.push({
            kind: 'lineup',
            leagueId: l.id,
            leagueName: l.name,
            at: next.first_kickoff,
            gameweek: next.gameweek,
            title: next.lineup ? `Verrouillage de ta compo J${next.gameweek} (déjà prête ✅)` : `Verrouillage de ta compo J${next.gameweek} — pas encore validée !`,
            link: `/league/${l.id}?tab=lineup`,
          });
        }
        // Journée commencée, pas encore calculée : clôture prévue si le calcul automatique est activé.
        if (config.autoCloseHours > 0) {
          const live = get<GameweekRow>(
            db,
            `SELECT g.* FROM gameweeks g WHERE g.closed_at IS NULL AND g.first_kickoff <= ?
               AND EXISTS (SELECT 1 FROM league_fixtures f WHERE f.league_id = ? AND f.gameweek = g.number AND f.status = 'scheduled')
             ORDER BY g.number LIMIT 1`,
            [now, l.id],
          );
          if (live) {
            const at = new Date(new Date(live.first_kickoff).getTime() + config.autoCloseHours * 3600_000).toISOString();
            if (at > now) {
              deadlines.push({ kind: 'close', leagueId: l.id, leagueName: l.name, at, gameweek: live.number, title: `Clôture de la J${live.number} (résultats)`, link: `/league/${l.id}?tab=fixtures` });
            }
          }
        }
      }
      // Fin du tour de mercato, si la ligue a une date limite (colonne ajoutée par le module mercato).
      const mercatoEnd = [l.mercato_deadline, l.mercato_round_ends_at, l.mercato_ends_at, l.round_deadline].find((v) => typeof v === 'string' && v) as string | undefined;
      if (mercatoEnd && mercatoEnd > now && l.status !== 'finished') {
        deadlines.push({ kind: 'mercato', leagueId: l.id, leagueName: l.name, at: mercatoEnd, title: `Fin du tour ${l.mercato_round} du mercato`, link: `/league/${l.id}?tab=mercato` });
      }
    }
    deadlines.sort((a, b) => a.at.localeCompare(b.at));
    return { now, deadlines };
  });

  // ---------- Calendrier des journées d'une ligue ----------
  app.get('/api/leagues/:id/calendar', async (req) => {
    const user = ctx.currentUser(req);
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const { league, member } = requireMembership(db, user.id, leagueId);
    const now = nowIso();
    const fixtures = all<{
      id: number; gameweek: number; round: number; status: string; home_member_id: number | null; away_member_id: number | null;
      home_score: number | null; away_score: number | null; home_team: string | null; away_team: string | null;
    }>(
      db,
      `SELECT f.id, f.gameweek, f.round, f.status, f.home_member_id, f.away_member_id, f.home_score, f.away_score,
              h.team_name AS home_team, a.team_name AS away_team
         FROM league_fixtures f
         LEFT JOIN league_members h ON h.id = f.home_member_id
         LEFT JOIN league_members a ON a.id = f.away_member_id
        WHERE f.league_id = ? AND (f.home_member_id = ? OR f.away_member_id = ?)`,
      [leagueId, member.id, member.id],
    );
    const byGw = new Map(fixtures.map((f) => [f.gameweek, f]));
    const lineups = new Set(all<{ gameweek: number }>(db, 'SELECT gameweek FROM weekly_lineups WHERE member_id = ?', [member.id]).map((r) => r.gameweek));
    const leagueGws = new Set(all<{ gameweek: number }>(db, 'SELECT DISTINCT gameweek FROM league_fixtures WHERE league_id = ?', [leagueId]).map((r) => r.gameweek));
    const gameweeks = all<GameweekRow>(db, 'SELECT * FROM gameweeks ORDER BY number');
    const nextOpen = gameweeks.find((g) => g.first_kickoff > now)?.number ?? null;

    return {
      league: { id: league.id, name: league.name, status: league.status },
      nextGameweek: nextOpen,
      gameweeks: gameweeks.map((g) => {
        const f = byGw.get(g.number);
        const status = g.closed_at || f?.status === 'played' ? 'played' : g.first_kickoff <= now ? 'live' : 'upcoming';
        let match = null;
        if (f) {
          const home = f.home_member_id === member.id;
          const mine = home ? f.home_score : f.away_score;
          const theirs = home ? f.away_score : f.home_score;
          match = {
            fixtureId: f.id,
            round: f.round,
            home,
            opponent: (home ? f.away_team : f.home_team) ?? 'Équipe supprimée',
            played: f.status === 'played',
            myScore: f.status === 'played' ? mine : null,
            opponentScore: f.status === 'played' ? theirs : null,
            result: f.status !== 'played' || mine == null || theirs == null ? null : mine > theirs ? 'W' : mine < theirs ? 'L' : 'D',
            lineupSaved: lineups.has(g.number),
          };
        }
        return { number: g.number, label: g.label, firstKickoff: g.first_kickoff, closedAt: g.closed_at, status, inLeague: leagueGws.has(g.number), match };
      }),
    };
  });
};
