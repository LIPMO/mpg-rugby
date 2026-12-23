// Le film d'un match : on replace les points de la feuille sur 80 minutes, toujours de la même façon pour un même match.
import { CARD_INFO } from '../../lib/rules';
import type { PlayerLine, TeamResult } from '../../lib/types';
import type { MatchResult } from '../../lib/types-play';

export type Side = 'home' | 'away';
export type EventKind = 'card' | 'try' | 'virtual' | 'conversion' | 'penalty' | 'sub' | 'orange' | 'half' | 'end';

export interface MatchEvent {
  key: string;
  minute: number;
  side: Side | null;
  kind: EventKind;
  emoji: string;
  title: string;
  name: string;
  points: number;
  /** Score après l'action. */
  score: [number, number];
}

/** Hasard reproductible (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Répartit les points au pied d'un joueur en transformations (2) et pénalités (3), sans dépasser les essais à transformer. */
function splitKicks(points: number, tries: number): { conversions: number; penalties: number } {
  for (let c = Math.min(tries, Math.floor(points / 2)); c >= 0; c--) if ((points - 2 * c) % 3 === 0) return { conversions: c, penalties: (points - 2 * c) / 3 };
  for (let c = 0; c * 2 <= points; c++) if ((points - 2 * c) % 3 === 0) return { conversions: c, penalties: (points - 2 * c) / 3 };
  return { conversions: 0, penalties: 0 };
}

type Draft = Omit<MatchEvent, 'score' | 'key'>;

export function matchTimeline(result: Pick<MatchResult, 'home' | 'away'>, seed: number): MatchEvent[] {
  const rnd = seeded(seed * 7919 + 17);
  const taken = new Set<number>([40, 80]);
  /** Minute libre la plus proche de celle qui est tirée. */
  const minute = (from: number, to: number) => {
    let m = from + Math.floor(rnd() * (to - from + 1));
    for (let i = 0; i < 80 && taken.has(m); i++) m = m >= 79 ? 2 : m + 1;
    taken.add(m);
    return m;
  };
  const events: Draft[] = [];

  const team = (side: Side, t: TeamResult) => {
    if (t.cardCancelled) events.push({ minute: 0, side, kind: 'card', emoji: '↩️', title: 'Carte annulée', name: 'Même carte des deux côtés', points: 0 });
    else if (t.cardPlayed) events.push({ minute: 0, side, kind: 'card', emoji: CARD_INFO[t.cardPlayed].emoji, title: CARD_INFO[t.cardPlayed].name, name: CARD_INFO[t.cardPlayed].description, points: 0 });

    const mult = (p: PlayerLine) => (p.doubled ? 2 : 1);
    const twice = (p: PlayerLine) => (p.doubled ? ' (×2)' : '');
    const tries: number[] = [];
    for (const p of t.players) {
      if (p.replacedReason === 'absent') events.push({ minute: 1, side, kind: 'sub', emoji: '🔄', title: `Le n°${p.slot} est absent`, name: `${p.name} prend sa place`, points: 0 });
      if (p.replacedReason === 'note') events.push({ minute: 48 + Math.floor(rnd() * 16), side, kind: 'sub', emoji: '🔄', title: `Coaching au n°${p.slot}`, name: `${p.name} entre en jeu`, points: 0 });
      if (p.cartonOrange) events.push({ minute: 20 + Math.floor(rnd() * 45), side, kind: 'orange', emoji: '🟧', title: 'Carton orange', name: `${p.name} perd 1,5 sur sa note`, points: 0 });
      for (let i = 0; i < p.realTries; i++) {
        const m = minute(4, 77);
        tries.push(m);
        events.push({ minute: m, side, kind: 'try', emoji: '🏉', title: `Essai !${twice(p)}`, name: p.name, points: 5 * mult(p) });
      }
      if (p.virtualTry) {
        const m = minute(4, 77);
        tries.push(m);
        events.push({ minute: m, side, kind: 'virtual', emoji: '✨', title: `Essai virtuel !${twice(p)}`, name: `${p.name}, noté ${String(p.rating).replace('.', ',')}`, points: 5 * mult(p) });
      }
    }
    // Les transformations suivent les essais ; le reste des points au pied tombe au fil du match.
    tries.sort((a, b) => a - b);
    let next = 0;
    for (const p of t.players) {
      if (!p.kickPoints) continue;
      const k = splitKicks(p.kickPoints, tries.length - next);
      for (let i = 0; i < k.conversions; i++) {
        const after = tries[next++];
        const m = after === undefined ? minute(6, 78) : minute(after + 1, Math.min(79, after + 2));
        events.push({ minute: m, side, kind: 'conversion', emoji: '🎯', title: `Transformation${twice(p)}`, name: p.name, points: 2 * mult(p) });
      }
      for (let i = 0; i < k.penalties; i++) events.push({ minute: minute(3, 78), side, kind: 'penalty', emoji: '🥅', title: `Entre les perches${twice(p)}`, name: p.name, points: 3 * mult(p) });
    }
  };
  team('home', result.home);
  team('away', result.away);
  events.push({ minute: 40, side: null, kind: 'half', emoji: '🧃', title: 'Mi-temps', name: '', points: 0 });
  events.push({ minute: 80, side: null, kind: 'end', emoji: '📣', title: 'Coup de sifflet final', name: '', points: 0 });

  const score: [number, number] = [0, 0];
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.minute - b.e.minute || a.i - b.i)
    .map(({ e }, i) => {
      if (e.side === 'home') score[0] += e.points;
      if (e.side === 'away') score[1] += e.points;
      return { ...e, key: `${e.minute}-${i}`, score: [score[0], score[1]] as [number, number] };
    });
}
