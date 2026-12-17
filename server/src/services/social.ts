// « Le Comptoir » : le chat de la ligue et son fil d'actu automatique.
// v0.4 : réactions emoji, réponses (citation), sondages, mentions @Équipe, écussons, profils managers.
import { all, type Db, get, run, tx } from '../db.ts';
export { postSystem } from './feed.ts';
import { badRequest, forbidden, notFound } from '../errors.ts';
import { awardBadges, memberBadges, memberHistory } from './badges.ts';
import { requireMembership, standings } from './leagues.ts';
import { notifyUser } from './notifications.ts';

export const REACTIONS = ['👍', '😂', '🔥', '🍺', '😱', '❤️'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface MessageRow {
  id: number;
  kind: 'chat' | 'system';
  body: string;
  created_at: string;
  member_id: number | null;
  team_name: string | null;
  username: string | null;
  badge_emoji: string | null;
  badge_color1: string | null;
  badge_color2: string | null;
  reply_to_id: number | null;
  poll_id: number | null;
  mine: number;
}

const MESSAGE_SELECT = `SELECT msg.id, msg.kind, msg.body, msg.created_at, msg.member_id, msg.reply_to_id, msg.poll_id,
            m.team_name, u.username, m.badge_emoji, m.badge_color1, m.badge_color2, (msg.member_id = ?) AS mine
       FROM league_messages msg
       LEFT JOIN league_members m ON m.id = msg.member_id
       LEFT JOIN users u ON u.id = m.user_id`;

function pollView(db: Db, pollId: number, memberId: number) {
  const p = get<{ id: number; member_id: number | null; question: string; options: string; closed_at: string | null }>(
    db,
    'SELECT id, member_id, question, options, closed_at FROM league_polls WHERE id = ?',
    [pollId],
  );
  if (!p) return null;
  const labels = JSON.parse(p.options) as string[];
  const votes = all<{ option_index: number; n: number }>(db, 'SELECT option_index, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY option_index', [pollId]);
  const counts = new Map(votes.map((v) => [v.option_index, v.n]));
  const myVote = get<{ option_index: number }>(db, 'SELECT option_index FROM poll_votes WHERE poll_id = ? AND member_id = ?', [pollId, memberId]);
  return {
    id: p.id,
    question: p.question,
    options: labels.map((label, i) => ({ label, votes: counts.get(i) ?? 0 })),
    total: votes.reduce((s, v) => s + v.n, 0),
    myVote: myVote?.option_index ?? null,
    closed: !!p.closed_at,
    isAuthor: p.member_id === memberId,
  };
}

/** Ajoute réactions, citation et sondage aux messages bruts. */
function enrich(db: Db, rows: MessageRow[], memberId: number) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const reactions = all<{ message_id: number; emoji: string; n: number; mine: number }>(
    db,
    `SELECT message_id, emoji, COUNT(*) AS n, MAX(member_id = ?) AS mine FROM message_reactions
      WHERE message_id IN (${marks}) GROUP BY message_id, emoji`,
    [memberId, ...ids],
  );
  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter((x): x is number => !!x))];
  const replies = replyIds.length
    ? all<{ id: number; body: string; kind: string; team_name: string | null }>(
        db,
        `SELECT msg.id, msg.body, msg.kind, m.team_name FROM league_messages msg LEFT JOIN league_members m ON m.id = msg.member_id
          WHERE msg.id IN (${replyIds.map(() => '?').join(',')})`,
        replyIds,
      )
    : [];
  const replyMap = new Map(replies.map((r) => [r.id, r]));
  return rows.map((r) => {
    const reply = r.reply_to_id ? replyMap.get(r.reply_to_id) : undefined;
    return {
      ...r,
      mine: !!r.mine,
      reactions: REACTIONS.map((emoji) => {
        const x = reactions.find((y) => y.message_id === r.id && y.emoji === emoji);
        return x ? { emoji, count: x.n, mine: !!x.mine } : null;
      }).filter((x) => !!x),
      reply_to: r.reply_to_id
        ? reply
          ? { id: reply.id, body: reply.body.slice(0, 140), team_name: reply.kind === 'system' ? 'Le speaker du stade' : (reply.team_name ?? 'Ancien manager') }
          : { id: r.reply_to_id, body: 'Message supprimé', team_name: null }
        : null,
      poll: r.poll_id ? pollView(db, r.poll_id, memberId) : null,
    };
  });
}

function loadMessage(db: Db, messageId: number, memberId: number) {
  const row = get<MessageRow>(db, `${MESSAGE_SELECT} WHERE msg.id = ?`, [memberId, messageId]);
  if (!row) throw notFound('Message introuvable');
  return enrich(db, [row], memberId)[0];
}

/** Les 60 derniers messages (ou ceux après afterId, pour le rafraîchissement). */
export function listMessages(db: Db, userId: number, leagueId: number, afterId?: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const rows = all<MessageRow>(db, `${MESSAGE_SELECT} WHERE msg.league_id = ? AND msg.id > ? ORDER BY msg.id DESC LIMIT 60`, [
    member.id, leagueId, afterId ?? 0,
  ]);
  return enrich(db, rows.reverse(), member.id);
}

const lastPost = new Map<number, number>();

function antiFlood(memberId: number) {
  const now = Date.now();
  if ((lastPost.get(memberId) ?? 0) > now - 1500) throw badRequest('Doucement au comptoir ! Attends une seconde.');
  lastPost.set(memberId, now);
}

/** Managers mentionnés (@NomÉquipe, casse ignorée) dans un texte, hors auteur. */
export function findMentions(db: Db, leagueId: number, authorMemberId: number, body: string) {
  const members = all<{ id: number; user_id: number | null; team_name: string }>(
    db,
    'SELECT id, user_id, team_name FROM league_members WHERE league_id = ? AND id != ?',
    [leagueId, authorMemberId],
  );
  const lower = body.toLocaleLowerCase('fr');
  return members.filter((m) => lower.includes(`@${m.team_name.toLocaleLowerCase('fr')}`));
}

export function postMessage(db: Db, userId: number, leagueId: number, text: string, replyToId?: number) {
  const { member, league } = requireMembership(db, userId, leagueId);
  const body = text.trim().replace(/\n{3,}/g, '\n\n');
  if (!body) throw badRequest('Message vide');
  if (body.length > 500) throw badRequest('Message trop long (500 caractères max)');
  if (replyToId && !get(db, 'SELECT 1 FROM league_messages WHERE id = ? AND league_id = ?', [replyToId, leagueId])) {
    throw badRequest('Le message auquel tu réponds n’existe plus');
  }
  antiFlood(member.id);
  const { lastId } = run(db, "INSERT INTO league_messages (league_id, member_id, kind, body, reply_to_id) VALUES (?, ?, 'chat', ?, ?)", [
    leagueId, member.id, body, replyToId ?? null,
  ]);
  for (const m of findMentions(db, leagueId, member.id, body)) {
    if (!m.user_id) continue;
    notifyUser(db, m.user_id, {
      leagueId,
      kind: 'mention',
      title: `💬 ${member.team_name} t’a mentionné au Comptoir`,
      body: `${league.name} : ${body.slice(0, 140)}`,
      link: `/league/${leagueId}?tab=chat`,
    });
  }
  const count = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM league_messages WHERE member_id = ? AND kind = 'chat'", [member.id])!.n;
  if (count >= 50 && !get(db, "SELECT 1 FROM member_badges WHERE member_id = ? AND badge = 'bavard'", [member.id])) {
    awardBadges(db, leagueId, member.id);
  }
  return loadMessage(db, lastId, member.id);
}

/** Ajoute ou retire (bascule) une réaction emoji sur un message. */
export function toggleReaction(db: Db, userId: number, leagueId: number, messageId: number, emoji: string) {
  const { member } = requireMembership(db, userId, leagueId);
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw badRequest('Réaction inconnue');
  if (!get(db, 'SELECT 1 FROM league_messages WHERE id = ? AND league_id = ?', [messageId, leagueId])) throw notFound('Message introuvable');
  const { changes } = run(db, 'DELETE FROM message_reactions WHERE message_id = ? AND member_id = ? AND emoji = ?', [messageId, member.id, emoji]);
  if (!changes) run(db, 'INSERT INTO message_reactions (message_id, member_id, emoji) VALUES (?, ?, ?)', [messageId, member.id, emoji]);
  return loadMessage(db, messageId, member.id);
}

// ---------- Sondages ----------

export function createPoll(db: Db, userId: number, leagueId: number, question: string, options: string[]) {
  const { member } = requireMembership(db, userId, leagueId);
  const q = question.trim();
  const opts = options.map((o) => o.trim()).filter(Boolean);
  if (q.length < 3 || q.length > 200) throw badRequest('Question : entre 3 et 200 caractères');
  if (opts.length < 2 || opts.length > 6) throw badRequest('Il faut entre 2 et 6 choix');
  if (opts.some((o) => o.length > 60)) throw badRequest('Choix trop long (60 caractères max)');
  if (new Set(opts.map((o) => o.toLocaleLowerCase('fr'))).size !== opts.length) throw badRequest('Deux choix identiques');
  antiFlood(member.id);
  const messageId = tx(db, () => {
    const { lastId: pollId } = run(db, 'INSERT INTO league_polls (league_id, member_id, question, options) VALUES (?, ?, ?, ?)', [
      leagueId, member.id, q, JSON.stringify(opts),
    ]);
    return run(db, "INSERT INTO league_messages (league_id, member_id, kind, body, poll_id) VALUES (?, ?, 'chat', ?, ?)", [
      leagueId, member.id, `📊 ${q}`, pollId,
    ]).lastId;
  });
  return loadMessage(db, messageId, member.id);
}

function pollMessage(db: Db, leagueId: number, pollId: number) {
  const p = get<{ id: number; member_id: number | null; options: string; closed_at: string | null; message_id: number }>(
    db,
    `SELECT p.id, p.member_id, p.options, p.closed_at, msg.id AS message_id
       FROM league_polls p JOIN league_messages msg ON msg.poll_id = p.id
      WHERE p.id = ? AND p.league_id = ?`,
    [pollId, leagueId],
  );
  if (!p) throw notFound('Sondage introuvable');
  return p;
}

/** Vote (ou change son vote). */
export function votePoll(db: Db, userId: number, leagueId: number, pollId: number, option: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const p = pollMessage(db, leagueId, pollId);
  if (p.closed_at) throw badRequest('Sondage clos, trop tard !');
  const n = (JSON.parse(p.options) as string[]).length;
  if (!Number.isInteger(option) || option < 0 || option >= n) throw badRequest('Choix invalide');
  run(
    db,
    `INSERT INTO poll_votes (poll_id, member_id, option_index) VALUES (?, ?, ?)
     ON CONFLICT (poll_id, member_id) DO UPDATE SET option_index = excluded.option_index`,
    [pollId, member.id, option],
  );
  return loadMessage(db, p.message_id, member.id);
}

/** Clôture d'un sondage par son auteur. */
export function closePoll(db: Db, userId: number, leagueId: number, pollId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const p = pollMessage(db, leagueId, pollId);
  if (p.member_id !== member.id) throw forbidden('Seul l’auteur du sondage peut le clore');
  run(db, "UPDATE league_polls SET closed_at = COALESCE(closed_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id = ?", [pollId]);
  return loadMessage(db, p.message_id, member.id);
}

// ---------- Identité d'équipe (écusson + devise) ----------

export interface Identity {
  badgeEmoji: string;
  color1: string;
  color2: string;
  motto: string;
}

export function updateIdentity(db: Db, userId: number, leagueId: number, identity: Identity) {
  const { member } = requireMembership(db, userId, leagueId);
  const motto = identity.motto.trim().replace(/\s+/g, ' ');
  if (motto.length > 80) throw badRequest('Devise trop longue (80 caractères max)');
  run(db, 'UPDATE league_members SET badge_emoji = ?, badge_color1 = ?, badge_color2 = ?, motto = ? WHERE id = ?', [
    identity.badgeEmoji.trim(), identity.color1.toLowerCase(), identity.color2.toLowerCase(), motto || null, member.id,
  ]);
  return teamIdentities(db, userId, leagueId).find((t) => t.member_id === member.id)!;
}

/** Écussons et devises de toutes les équipes de la ligue. */
export function teamIdentities(db: Db, userId: number, leagueId: number) {
  requireMembership(db, userId, leagueId);
  return all<{ member_id: number; team_name: string; badge_emoji: string | null; badge_color1: string | null; badge_color2: string | null; motto: string | null }>(
    db,
    'SELECT id AS member_id, team_name, badge_emoji, badge_color1, badge_color2, motto FROM league_members WHERE league_id = ? ORDER BY joined_at',
    [leagueId],
  );
}

// ---------- Profil manager ----------

export function managerProfile(db: Db, userId: number, leagueId: number, memberId: number) {
  const { member: me } = requireMembership(db, userId, leagueId);
  const m = get<{
    id: number; team_name: string; username: string | null; joined_at: string; is_owner: number;
    badge_emoji: string | null; badge_color1: string | null; badge_color2: string | null; motto: string | null;
  }>(
    db,
    `SELECT m.id, m.team_name, u.username, m.joined_at, (m.user_id IS NOT NULL AND m.user_id = l.owner_id) AS is_owner,
            m.badge_emoji, m.badge_color1, m.badge_color2, m.motto
       FROM league_members m JOIN leagues l ON l.id = m.league_id LEFT JOIN users u ON u.id = m.user_id
      WHERE m.id = ? AND m.league_id = ?`,
    [memberId, leagueId],
  );
  if (!m) throw notFound('Manager introuvable');
  const table = standings(db, leagueId);
  const rankIdx = table.findIndex((r) => r.member_id === memberId);
  const row = table[rankIdx];
  const history = memberHistory(db, leagueId, memberId);

  // Série en cours (V, N ou D consécutifs à partir du dernier match)
  let streak: { result: 'V' | 'N' | 'D'; count: number } | null = null;
  for (const h of [...history].reverse()) {
    if (!streak) streak = { result: h.result, count: 1 };
    else if (h.result === streak.result) streak.count++;
    else break;
  }

  // Meilleur joueur : le plus de points cumulés sous les couleurs de l'équipe
  const totals = new Map<number, { playerId: number; name: string; points: number; matches: number }>();
  for (const h of history) {
    for (const p of h.players) {
      if (!p.playerId || !p.played) continue;
      const t = totals.get(p.playerId) ?? { playerId: p.playerId, name: p.name, points: 0, matches: 0 };
      t.points += p.points;
      t.matches++;
      totals.set(p.playerId, t);
    }
  }
  const bestPlayer = [...totals.values()].sort((a, b) => b.points - a.points || b.matches - a.matches)[0] ?? null;
  const messages = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM league_messages WHERE member_id = ? AND kind = 'chat'", [memberId])!.n;

  return {
    member: { ...m, is_owner: !!m.is_owner, is_me: m.id === me.id },
    rank: rankIdx >= 0 ? rankIdx + 1 : null,
    teams: table.length,
    record: row
      ? {
          played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, table_points: row.table_points,
          points_for: row.points_for, points_against: row.points_against, tries_for: row.tries_for, bonus: row.bonus,
        }
      : null,
    streak,
    bestPlayer,
    messages,
    badges: memberBadges(db, memberId),
    recentResults: history
      .slice(-5)
      .reverse()
      .map(({ players: _p, ...h }) => h),
  };
}
