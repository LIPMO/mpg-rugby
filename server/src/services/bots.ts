// Bots : des équipes tenues par le jeu, pour jouer tout de suite même sans avoir réuni ses potes.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { type Card, CARDS, type Position } from '../rules/constants.ts';
import { missingPositions, pickPlayer, type PoolPlayer, shuffle } from './draft.ts';
import { postSystem } from './feed.ts';
import { type LeagueRow, type MemberRow, requireOwner } from './leagues.ts';
import { plural } from '../text.ts';

export const BOT_TEAMS: { name: string; emoji: string; colors: [string, string]; motto: string }[] = [
  { name: 'RC Boulon', emoji: '🔩', colors: ['#64748b', '#f5a524'], motto: 'Serré, mais toujours debout.' },
  { name: 'AS Saucisson Mécanique', emoji: '🌭', colors: ['#b4232c', '#ffcf7a'], motto: 'Tranché net dans les rucks.' },
  { name: 'Stade Automate', emoji: '🤖', colors: ['#0ea5e9', '#0f172a'], motto: 'Programmés pour la mêlée.' },
  { name: 'US Tire-Bouchon', emoji: '🍾', colors: ['#1f6f4a', '#fbf1e3'], motto: 'On débouche les situations.' },
  { name: 'Les Robots du Comptoir', emoji: '🍺', colors: ['#f5a524', '#1c120d'], motto: 'La mousse ne descend jamais.' },
  { name: 'Racing Rillettes', emoji: '🥖', colors: ['#dc2626', '#fde68a'], motto: 'On étale tout le monde.' },
  { name: 'Union Cornichon', emoji: '🥒', colors: ['#3f6212', '#d9f99d'], motto: 'Petits, mais croquants.' },
  { name: 'Entente des Pipelettes', emoji: '📣', colors: ['#7c3aed', '#fde68a'], motto: 'On parle à l’arbitre, poliment.' },
  { name: 'CO Planche Mixte', emoji: '🧀', colors: ['#ca8a04', '#78350f'], motto: 'Un peu de tout, jamais rien.' },
  { name: 'Sporting Béret', emoji: '🎩', colors: ['#111827', '#ef4444'], motto: 'Bien vissés sur la tête.' },
  { name: 'Avenir du Tire-Fesses', emoji: '⛷️', colors: ['#38bdf8', '#f8fafc'], motto: 'Ça monte tout seul.' },
  { name: 'Olympique Moustache', emoji: '🥸', colors: ['#78350f', '#fbbf24'], motto: 'Frisés, jamais décoiffés.' },
];

export function botCount(db: Db, leagueId: number): number {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members WHERE league_id = ? AND is_bot = 1', [leagueId])!.n;
}

/** Équipes de bots dont le nom n'est pas déjà pris dans la ligue. */
function freeTeams(db: Db, leagueId: number) {
  const used = new Set(all<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE league_id = ?', [leagueId]).map((m) => m.team_name));
  return shuffle(BOT_TEAMS.filter((x) => !used.has(x.name)));
}

/** Ajoute des bots (à appeler dans une transaction). */
export function insertBots(db: Db, league: Pick<LeagueRow, 'id' | 'budget'>, count: number): string[] {
  return freeTeams(db, league.id)
    .slice(0, count)
    .map((t) => {
      run(
        db,
        'INSERT INTO league_members (league_id, user_id, team_name, budget_remaining, is_bot, badge_emoji, badge_color1, badge_color2, motto) VALUES (?, NULL, ?, ?, 1, ?, ?, ?, ?)',
        [league.id, t.name, league.budget, t.emoji, t.colors[0], t.colors[1], t.motto],
      );
      return t.name;
    });
}

/** Un manager s'en va : un bot garde son effectif et ses points. Ses enchères et ses offres d'échange en attente tombent. */
export function replaceByBot(db: Db, leagueId: number, memberId: number): string {
  const t = freeTeams(db, leagueId)[0];
  run(db, "DELETE FROM mercato_bids WHERE member_id = ? AND status = 'pending'", [memberId]);
  run(db, "UPDATE trade_offers SET status = 'cancelled', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE status = 'pending' AND (from_member_id = ? OR to_member_id = ?)", [memberId, memberId]);
  run(db, 'UPDATE league_members SET user_id = NULL, is_bot = 1, team_name = ?, badge_emoji = ?, badge_color1 = ?, badge_color2 = ?, motto = ? WHERE id = ?', [
    t.name, t.emoji, t.colors[0], t.colors[1], t.motto, memberId,
  ]);
  return t.name;
}

export function addBots(db: Db, userId: number, leagueId: number, count: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    if (league.status !== 'mercato') throw badRequest('La saison a déjà commencé');
    const n = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members WHERE league_id = ?', [leagueId])!.n;
    if (n + count > league.max_members) throw badRequest(`Il reste ${plural(league.max_members - n, 'place')} dans la ligue`);
    const names = insertBots(db, league, count);
    postSystem(db, leagueId, `🤖 ${names.join(', ')} ${names.length > 1 ? 'rejoignent' : 'rejoint'} la ligue. Un pote qui arrive prendra leur place.`);
    return { added: names };
  });
}

export function removeBot(db: Db, userId: number, leagueId: number, memberId: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    if (league.status !== 'mercato') throw badRequest('Un bot ne peut plus partir une fois la saison lancée');
    if (run(db, 'DELETE FROM league_members WHERE id = ? AND league_id = ? AND is_bot = 1', [memberId, leagueId]).changes === 0) throw notFound('Bot introuvable');
    return { removed: true };
  });
}

/** Enchères des bots pour le tour en cours : ils visent les postes qui leur manquent, à un prix raisonnable. */
export function placeBotBids(db: Db, league: LeagueRow): number {
  const bots = all<MemberRow>(db, 'SELECT * FROM league_members WHERE league_id = ? AND is_bot = 1', [league.id]);
  if (!bots.length) return 0;
  const pool = all<PoolPlayer>(
    db,
    'SELECT id, position, price FROM real_players WHERE active = 1 AND unavailable = 0 AND id NOT IN (SELECT player_id FROM league_rosters WHERE league_id = ?)',
    [league.id],
  );
  let placed = 0;
  for (const bot of bots) {
    if (get(db, 'SELECT 1 FROM mercato_bids WHERE member_id = ? AND round = ?', [bot.id, league.mercato_round])) continue;
    const have = all<{ position: Position }>(db, 'SELECT p.position FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?', [bot.id]).map((r) => r.position);
    const needs = missingPositions(have).slice(0, 8);
    let budget = bot.budget_remaining;
    let free = pool;
    needs.forEach((need, i) => {
      const left = needs.length - i - 1;
      const share = budget / (left + Math.max(1, missingPositions(have).length - needs.length + 1));
      const p = pickPlayer(free, need.position, share * (need.starter ? 1.5 : 0.8), budget - left * 2);
      if (!p || p.price > budget) return;
      const amount = Math.min(budget, Math.round(p.price * (1 + Math.random() * 0.3)) + Math.floor(Math.random() * 3));
      free = free.filter((x) => x.id !== p.id);
      budget -= amount;
      run(db, 'INSERT INTO mercato_bids (league_id, member_id, player_id, amount, round) VALUES (?, ?, ?, ?, ?)', [league.id, bot.id, p.id, amount, league.mercato_round]);
      placed++;
    });
  }
  return placed;
}

/** Une fois sur trois, un bot joue une carte qu'il lui reste. */
export function botCard(db: Db, league: Pick<LeagueRow, 'cards_per_season'>, memberId: number): Card | null {
  if (Math.random() > 0.33) return null;
  const used = all<{ card: Card; n: number }>(db, "SELECT card, COUNT(*) AS n FROM weekly_lineups WHERE member_id = ? AND card IS NOT NULL AND COALESCE(card_status, '') <> 'cancelled' GROUP BY card", [memberId]);
  const left = CARDS.filter((c) => (used.find((u) => u.card === c)?.n ?? 0) < league.cards_per_season);
  return left.length ? left[Math.floor(Math.random() * left.length)] : null;
}

/** Un pote prend la place d'un bot (ou d'un compte supprimé) : il garde l'effectif, le budget et les points de l'équipe. */
export function takeOverBot(db: Db, league: LeagueRow, userId: number, teamName: string, order: number[] = []): boolean {
  const bots = all<{ id: number; team_name: string }>(db, 'SELECT id, team_name FROM league_members WHERE league_id = ? AND user_id IS NULL ORDER BY id', [league.id]);
  if (!bots.length) return false;
  const bot = bots.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))[0];
  run(db, 'UPDATE league_members SET user_id = ?, team_name = ?, is_bot = 0, badge_emoji = NULL, badge_color1 = NULL, badge_color2 = NULL, motto = NULL WHERE id = ?', [userId, teamName, bot.id]);
  postSystem(db, league.id, `🔁 ${teamName} prend la place de ${bot.team_name}. Bienvenue !`);
  return true;
}
