import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Position } from '../src/rules/constants.ts';
import { roundRobin } from '../src/rules/fixtures.ts';
import { computeMatch, type PlayerInfo, type PlayerStats, type TeamInput } from '../src/rules/scoring.ts';

// Positions types pour les 15 titulaires + 8 remplaçants
const XV: Position[] = ['PIL', 'TAL', 'PIL', '2L', '2L', '3L', '3L', '3L', 'DM', 'DO', 'AIL', 'CEN', 'CEN', 'AIL', 'ARR'];
const BENCH: Position[] = ['PIL', 'TAL', '2L', '3L', 'DM', 'DO', 'CEN', 'ARR'];

function makeTeam(offset: number) {
  const players = new Map<number, PlayerInfo>();
  const slots: Record<number, number> = {};
  [...XV, ...BENCH].forEach((pos, i) => {
    const pid = offset + i + 1;
    players.set(pid, { id: pid, name: `J${pid}`, position: pos });
    slots[i + 1] = pid;
  });
  return { players, slots };
}

function setup(rating = 6) {
  const h = makeTeam(0);
  const a = makeTeam(100);
  const players = new Map([...h.players, ...a.players]);
  const stats = new Map<number, PlayerStats>();
  for (let s = 1; s <= 15; s++) {
    stats.set(s, { minutes: 80, rating, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
    stats.set(100 + s, { minutes: 80, rating, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  }
  const home: TeamInput = { slots: h.slots, card: null };
  const away: TeamInput = { slots: a.slots, card: null };
  return { players, stats, home, away };
}

test('match nul 0-0 : 2 points chacun', () => {
  const { players, stats, home, away } = setup();
  const r = computeMatch(home, away, players, stats);
  assert.equal(r.home.score, 0);
  assert.equal(r.winner, 'draw');
  assert.equal(r.homeTablePoints, 2);
  assert.equal(r.awayTablePoints, 2);
});

test('essais réels et points au pied', () => {
  const { players, stats, home, away } = setup();
  stats.set(11, { minutes: 80, rating: 7, tries: 2, conversions: 0, penalties: 0, dropGoals: 0 });
  stats.set(10, { minutes: 80, rating: 7, tries: 0, conversions: 2, penalties: 3, dropGoals: 1 });
  const r = computeMatch(home, away, players, stats);
  assert.equal(r.home.score, 2 * 5 + 2 * 2 + 3 * 3 + 3);
  assert.equal(r.home.realTries, 2);
  assert.equal(r.winner, 'home');
});

test('essai virtuel : note ≥ 7,5 et supérieure à la moyenne défensive adverse', () => {
  const { players, stats, home, away } = setup(6);
  stats.set(6, { minutes: 80, rating: 8, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 }); // avant
  stats.set(12, { minutes: 80, rating: 7, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 }); // < 7,5 → rien
  const r = computeMatch(home, away, players, stats);
  assert.equal(r.home.virtualTries, 1);
  assert.equal(r.home.score, 5);
  assert.ok(r.home.players.find((p) => p.slot === 6)!.virtualTry);
});

test("pas d'essai virtuel si la défense adverse est trop forte", () => {
  const { players, stats, home, away } = setup(6);
  for (let s = 1; s <= 8; s++) stats.set(100 + s, { minutes: 80, rating: 8.5, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  stats.set(6, { minutes: 80, rating: 8, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  const r = computeMatch(home, away, players, stats);
  assert.equal(r.home.virtualTries, 0);
});

test('remplacement automatique : titulaire absent remplacé par un remplaçant de la même ligne', () => {
  const { players, stats, home, away } = setup(6);
  stats.delete(1); // pilier absent
  stats.set(16, { minutes: 30, rating: 6.5, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 }); // pilier remplaçant
  stats.set(23, { minutes: 30, rating: 9, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 }); // arrière remplaçant (autre ligne)
  const r = computeMatch(home, away, players, stats);
  const slot1 = r.home.players.find((p) => p.slot === 1)!;
  assert.equal(slot1.playerId, 16);
  assert.equal(slot1.replacedReason, 'absent');
});

test('remplacement pour note < 4,5, et seuil 5,5 avec le Coaching de la 50e', () => {
  const { players, stats, home, away } = setup(6);
  stats.set(12, { minutes: 80, rating: 5, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  stats.set(22, { minutes: 20, rating: 6, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 }); // centre remplaçant
  let r = computeMatch(home, away, players, stats);
  assert.equal(r.home.players.find((p) => p.slot === 12)!.playerId, 12, 'note 5 ≥ 4,5 : pas de remplacement');
  r = computeMatch({ ...home, card: 'coaching_50' }, away, players, stats);
  assert.equal(r.home.players.find((p) => p.slot === 12)!.playerId, 22, 'note 5 < 5,5 : remplacé');
});

test('Chistera : double les points de la charnière', () => {
  const { players, stats, home, away } = setup();
  stats.set(9, { minutes: 80, rating: 7, tries: 1, conversions: 0, penalties: 0, dropGoals: 0 });
  stats.set(10, { minutes: 80, rating: 7, tries: 0, conversions: 1, penalties: 2, dropGoals: 0 });
  const r = computeMatch({ ...home, card: 'chistera' }, away, players, stats);
  assert.equal(r.home.score, (5 + 2 + 6) * 2);
});

test('Bus : +1 à la moyenne défensive, bloque un essai virtuel', () => {
  const { players, stats, home, away } = setup(7);
  stats.set(6, { minutes: 80, rating: 7.5, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  assert.equal(computeMatch(home, away, players, stats).home.virtualTries, 1);
  const r = computeMatch(home, { ...away, card: 'bus' }, players, stats);
  assert.equal(r.away.defenseAverage.AV, 8);
  assert.equal(r.home.virtualTries, 0);
});

test('Carton Orange : -1,5 au meilleur joueur adverse', () => {
  const { players, stats, home, away } = setup(6);
  stats.set(15, { minutes: 80, rating: 8, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 });
  const r = computeMatch(home, { ...away, card: 'carton_orange' }, players, stats);
  const p = r.home.players.find((x) => x.slot === 15)!;
  assert.equal(p.rating, 6.5);
  assert.ok(p.cartonOrange);
  assert.equal(r.home.virtualTries, 0);
});

test('même carte des deux côtés : annulation mutuelle', () => {
  const { players, stats, home, away } = setup();
  stats.set(9, { minutes: 80, rating: 7, tries: 1, conversions: 0, penalties: 0, dropGoals: 0 });
  const r = computeMatch({ ...home, card: 'chistera' }, { ...away, card: 'chistera' }, players, stats);
  assert.ok(r.home.cardCancelled);
  assert.equal(r.home.cardPlayed, null);
  assert.equal(r.home.score, 5);
});

test('bonus offensif (+3 essais) et Troisième Mi-Temps', () => {
  const { players, stats, home, away } = setup();
  stats.set(11, { minutes: 80, rating: 6, tries: 3, conversions: 0, penalties: 0, dropGoals: 0 });
  const r = computeMatch({ ...home, card: 'troisieme_mi_temps' }, away, players, stats);
  assert.equal(r.homeTablePoints, 4 + 1 + 1);
  assert.equal(r.awayTablePoints, 0);
});

test('bonus défensif : défaite de 5 points ou moins', () => {
  const { players, stats, home, away } = setup();
  stats.set(11, { minutes: 80, rating: 6, tries: 1, conversions: 0, penalties: 0, dropGoals: 0 });
  const r = computeMatch(home, away, players, stats);
  assert.equal(r.homeTablePoints, 4);
  assert.equal(r.awayTablePoints, 1);
});

test('calendrier aller-retour à 8 : 14 journées, chaque paire 2 fois', () => {
  const p = roundRobin([1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(p.length, 56);
  assert.equal(Math.max(...p.map((x) => x.round)), 14);
  for (let r = 1; r <= 14; r++) {
    const teams = p.filter((x) => x.round === r).flatMap((x) => [x.home, x.away]);
    assert.equal(new Set(teams).size, 8);
  }
  const key = (a: number, b: number) => `${a}-${b}`;
  const seen = new Set(p.map((x) => key(x.home, x.away)));
  assert.equal(seen.size, 56, 'chaque rencontre une fois à domicile, une fois à l’extérieur');
});
