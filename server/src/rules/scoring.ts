// Moteur de calcul d'un match Mon Brémus (fonction pure, sans base de données → facile à tester).
import {
  BENCH_SLOTS,
  type Card,
  type Line,
  lineOfPosition,
  lineOfSlot,
  type Position,
  RULES,
  STARTER_SLOTS,
} from './constants.ts';

export interface PlayerInfo {
  id: number;
  name: string;
  position: Position;
}

/** Statistiques réelles d'un joueur pour une journée. Absent de la map = n'a pas joué. */
export interface PlayerStats {
  minutes: number;
  rating: number; // note sur 10
  tries: number;
  conversions: number;
  penalties: number;
  dropGoals: number;
}

export interface TeamInput {
  /** numéro de maillot (1–23) → id joueur */
  slots: Record<number, number | null | undefined>;
  card: Card | null;
}

export interface PlayerLine {
  slot: number;
  playerId: number | null;
  name: string;
  position: Position | null;
  /** true si ce joueur est entré pour remplacer le titulaire du numéro */
  substitute: boolean;
  replacedPlayerId: number | null;
  replacedReason: 'absent' | 'note' | null;
  played: boolean;
  baseRating: number | null;
  rating: number | null; // après carton orange
  cartonOrange: boolean;
  realTries: number;
  virtualTry: boolean;
  kickPoints: number;
  doubled: boolean; // chistera
  points: number;
}

export interface TeamResult {
  score: number;
  realTries: number;
  virtualTries: number;
  tries: number;
  defenseAverage: Record<Line, number>;
  cardPlayed: Card | null;
  cardCancelled: boolean;
  players: PlayerLine[];
}

export interface MatchResult {
  home: TeamResult;
  away: TeamResult;
  homeTablePoints: number;
  awayTablePoints: number;
  winner: 'home' | 'away' | 'draw';
  /** détail des bonus pour l'affichage */
  bonuses: { home: string[]; away: string[] };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function hasPlayed(stats: PlayerStats | undefined): stats is PlayerStats {
  return !!stats && stats.minutes > 0;
}

/** Étape 1 : remplacements automatiques par un remplaçant de la même ligne. */
function buildEffectiveXV(
  team: TeamInput,
  players: Map<number, PlayerInfo>,
  stats: Map<number, PlayerStats>,
  threshold: number,
): PlayerLine[] {
  const usedBench = new Set<number>();
  const benchIds = BENCH_SLOTS.map((s) => team.slots[s]).filter((id): id is number => !!id && players.has(id));

  const result: PlayerLine[] = [];
  for (const slot of STARTER_SLOTS) {
    const starterId = team.slots[slot] ?? null;
    const starter = starterId ? players.get(starterId) : undefined;
    const starterStats = starterId ? stats.get(starterId) : undefined;
    const line = lineOfSlot(slot);

    let chosenId: number | null = starter ? starter.id : null;
    let reason: 'absent' | 'note' | null = null;

    const starterPlayed = hasPlayed(starterStats);
    const needsSub = !starterPlayed || starterStats.rating < threshold;
    if (needsSub) {
      // Meilleur remplaçant disponible de la même ligne ayant joué.
      let best: { id: number; rating: number } | null = null;
      for (const benchId of benchIds) {
        if (usedBench.has(benchId)) continue;
        const info = players.get(benchId)!;
        if (lineOfPosition(info.position) !== line) continue;
        const s = stats.get(benchId);
        if (!hasPlayed(s)) continue;
        if (!best || s.rating > best.rating) best = { id: benchId, rating: s.rating };
      }
      // Remplacement pour mauvaise note uniquement si le remplaçant a une meilleure note.
      if (best && (!starterPlayed || best.rating > starterStats.rating)) {
        usedBench.add(best.id);
        chosenId = best.id;
        reason = starterPlayed ? 'note' : 'absent';
      }
    }

    const info = chosenId ? players.get(chosenId) : undefined;
    const s = chosenId ? stats.get(chosenId) : undefined;
    const played = hasPlayed(s);
    result.push({
      slot,
      playerId: info ? info.id : null,
      name: info ? info.name : '— vide —',
      position: info ? info.position : null,
      substitute: reason !== null,
      replacedPlayerId: reason !== null ? starterId : null,
      replacedReason: reason,
      played,
      baseRating: played ? s.rating : null,
      rating: played ? s.rating : null,
      cartonOrange: false,
      realTries: played ? s.tries : 0,
      virtualTry: false,
      kickPoints: played ? s.conversions * RULES.CONVERSION_POINTS + s.penalties * RULES.PENALTY_POINTS + s.dropGoals * RULES.DROP_POINTS : 0,
      doubled: false,
      points: 0,
    });
  }
  return result;
}

function applyCartonOrange(xv: PlayerLine[]): void {
  let target: PlayerLine | null = null;
  for (const p of xv) {
    if (p.rating === null) continue;
    if (!target || p.rating > (target.rating ?? -Infinity)) target = p;
  }
  if (target && target.rating !== null) {
    target.rating = round1(target.rating - RULES.CARTON_ORANGE_MALUS);
    target.cartonOrange = true;
  }
}

function defenseAverages(xv: PlayerLine[], bus: boolean): Record<Line, number> {
  const acc: Record<Line, { sum: number; n: number }> = { AV: { sum: 0, n: 0 }, TQ: { sum: 0, n: 0 } };
  for (const p of xv) {
    const line = lineOfSlot(p.slot);
    acc[line].sum += p.rating ?? RULES.ABSENT_RATING;
    acc[line].n += 1;
  }
  const bonus = bus ? RULES.BUS_BONUS : 0;
  return {
    AV: round1((acc.AV.n ? acc.AV.sum / acc.AV.n : RULES.ABSENT_RATING) + bonus),
    TQ: round1((acc.TQ.n ? acc.TQ.sum / acc.TQ.n : RULES.ABSENT_RATING) + bonus),
  };
}

function scoreTeam(xv: PlayerLine[], opponentDefense: Record<Line, number>, chistera: boolean) {
  let score = 0;
  let realTries = 0;
  let virtualTries = 0;
  for (const p of xv) {
    if (!p.played || p.rating === null) continue;
    // Essai virtuel : note ≥ 7,5 ET strictement supérieure à la moyenne défensive de la ligne adverse,
    // uniquement pour un joueur qui n'a pas marqué d'essai réel.
    const line = lineOfSlot(p.slot);
    if (p.realTries === 0 && p.rating >= RULES.VIRTUAL_TRY_MIN_RATING && p.rating > opponentDefense[line]) {
      p.virtualTry = true;
    }
    let pts = (p.realTries + (p.virtualTry ? 1 : 0)) * RULES.TRY_POINTS + p.kickPoints;
    if (chistera && (p.slot === 9 || p.slot === 10)) {
      pts *= 2;
      p.doubled = true;
    }
    p.points = pts;
    score += pts;
    realTries += p.realTries;
    virtualTries += p.virtualTry ? 1 : 0;
  }
  return { score, realTries, virtualTries };
}

export function computeMatch(
  home: TeamInput,
  away: TeamInput,
  players: Map<number, PlayerInfo>,
  stats: Map<number, PlayerStats>,
): MatchResult {
  // Annulation mutuelle : même carte jouée des deux côtés → les deux sont annulées (et remboursées).
  const cancelled = home.card !== null && home.card === away.card;
  const hc: Card | null = cancelled ? null : home.card;
  const ac: Card | null = cancelled ? null : away.card;

  const hXV = buildEffectiveXV(home, players, stats, hc === 'coaching_50' ? RULES.SUB_THRESHOLD_COACHING : RULES.SUB_THRESHOLD);
  const aXV = buildEffectiveXV(away, players, stats, ac === 'coaching_50' ? RULES.SUB_THRESHOLD_COACHING : RULES.SUB_THRESHOLD);

  // Le carton orange touche le joueur adverse le mieux noté.
  if (hc === 'carton_orange') applyCartonOrange(aXV);
  if (ac === 'carton_orange') applyCartonOrange(hXV);

  const hDef = defenseAverages(hXV, hc === 'bus');
  const aDef = defenseAverages(aXV, ac === 'bus');

  const h = scoreTeam(hXV, aDef, hc === 'chistera');
  const a = scoreTeam(aXV, hDef, ac === 'chistera');

  const hTries = h.realTries + h.virtualTries;
  const aTries = a.realTries + a.virtualTries;

  const bonuses = { home: [] as string[], away: [] as string[] };
  let hPts = 0;
  let aPts = 0;
  let winner: MatchResult['winner'];
  if (h.score === a.score) {
    winner = 'draw';
    hPts = aPts = RULES.DRAW_POINTS;
  } else {
    winner = h.score > a.score ? 'home' : 'away';
    const wScore = winner === 'home' ? h.score : a.score;
    const lScore = winner === 'home' ? a.score : h.score;
    const wTries = winner === 'home' ? hTries : aTries;
    const lTries = winner === 'home' ? aTries : hTries;
    const wCard = winner === 'home' ? hc : ac;
    const wB = winner === 'home' ? bonuses.home : bonuses.away;
    const lB = winner === 'home' ? bonuses.away : bonuses.home;
    let w = RULES.WIN_POINTS;
    let l = RULES.LOSS_POINTS;
    if (wTries - lTries >= RULES.OFFENSIVE_BONUS_TRY_GAP) {
      w += 1;
      wB.push('Bonus offensif');
    }
    if (wCard === 'troisieme_mi_temps') {
      w += 1;
      wB.push('Troisième Mi-Temps');
    }
    if (wScore - lScore <= RULES.DEFENSIVE_BONUS_MAX_GAP) {
      l += 1;
      lB.push('Bonus défensif');
    }
    if (winner === 'home') {
      hPts = w;
      aPts = l;
    } else {
      aPts = w;
      hPts = l;
    }
  }

  return {
    home: {
      ...h,
      tries: hTries,
      defenseAverage: hDef,
      cardPlayed: hc,
      cardCancelled: cancelled,
      players: hXV,
    },
    away: {
      ...a,
      tries: aTries,
      defenseAverage: aDef,
      cardPlayed: ac,
      cardCancelled: cancelled,
      players: aXV,
    },
    homeTablePoints: hPts,
    awayTablePoints: aPts,
    winner,
    bonuses,
  };
}
