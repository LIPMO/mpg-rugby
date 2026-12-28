// Top 14 réel : lecture des pages, cotes, moteur de notes, enregistrement et clôture automatique (sans réseau).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, get, openDb, run } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';
import { computeRealMatch, editRealMatch, roundState, saveSheet } from '../src/services/realStats.ts';
import { findClub, TOP14_CLUBS } from '../src/top14/clubs.ts';
import { chance, decompose, playSide } from '../src/top14/engine.ts';
import { applyMatches, applySquads, matchStatus, mergeResults, realTable, type SeasonMatch, snapshot } from '../src/top14/season.ts';
import { applySeason, bootTop14, closeReadyRounds } from '../src/top14/sync.ts';
import { priceOf, skillOf } from '../src/top14/value.ts';
import { mergeSquads, parseDate, parseResults, parseScorers, parseSquad, splitName } from '../src/top14/wikitext.ts';

const line = (n: number, name: string, extra = '|| {{FRA}} || - || Formé au club || 2024') => `|-\n| [[${name}]] || {{date|${(n % 27) + 1}|3|1998|en rugby à XV|âge=oui}} ${extra}`;
const filler = (n: number, tag: string) => Array.from({ length: n }, (_, i) => line(i, `Joueur ${tag}${String.fromCharCode(97 + i)}`)).join('\n');

const TABLE = `== Histoire ==
texte
=== Effectif 2026-2027 ===
{|class="wikitable"
|+ Effectif<ref>{{Lien web |titre=x}}</ref>
! scope="col" | Nom
|-
! colspan="6"| [[Pilier (rugby à XV)|Piliers]]
|-
| [[Jean-Baptiste Gros (rugby à XV)|Jean-Baptiste Gros]] || {{date|29|5|1999|en rugby à XV|âge=oui}} || {{FRA}} || [[Équipe de France de rugby à XV|48 (10)]] || Formé au club || 2017
${filler(18, 'p')}
|-
! colspan="6"| [[Demi de mêlée (rugby à XV)|Demis de mêlée]]
|-
|[[Édouard-Junior Jabea Njocke]]
|{{date|19 août 2006|en rugby à XV|âge=oui}}
|{{Irlande rugby}}
| -
|{{prêt}} [[Provence Rugby]]
|2025
|-
| {{prêt}} [[Hayam El Bibouji]] || {{date|13|12|2001|en rugby à XV|âge=oui}} || {{MAR}} || {{MAR-d}} || [[Section paloise (rugby à XV)|Section paloise]] || 2025
|}
== Palmarès ==
| [[Pas un joueur]] || a || b || c`;

const REFF = `=== Effectif professionnel ===
{{Reff début|team=x}}
{{Reff joueur|prénom=Juan Cruz|nom=Mallía|pos=Ai|jour=11|mois=9|an=1996|nat=Argentine|sel={{Argentine rugby}}|ancien club=[[Jaguares|Jaguares]]|bless=oui}}
{{Reff joueur|prénom=Brent|nom=Liufau|pos=2L|jour=21|mois=3|an=2004|nat=France|sel=-|ancien club=CRAC|note=Prêt}}
${Array.from({ length: 20 }, (_, i) => `{{Reff joueur|prénom=Test|nom=N${String.fromCharCode(97 + i)}|pos=FL|jour=1|mois=1|an=2000|nat=France|sel={{France -20 rugby}}|ancien club=[[A|B]]}}`).join('\n')}
=== Effectif centre de formation ===
{{Reff joueur|prénom=Trop|nom=Jeune|pos=P|jour=1|mois=1|an=2008|nat=France|sel=-}}`;

test('effectif en tableau : postes, noms, dates, sélections, prêts', () => {
  const p = parseSquad(TABLE, '2026-2027');
  assert.equal(p.length, 21);
  const gros = p.find((x) => x.last === 'Gros')!;
  assert.deepEqual([gros.first, gros.position, gros.caps, gros.birth, gros.page, gros.previousClub], ['Jean-Baptiste', 'PIL', 48, '1999-05-29', 'Jean-Baptiste Gros (rugby à XV)', null]);
  const jabea = p.find((x) => x.last === 'Jabea Njocke')!;
  assert.deepEqual([jabea.position, jabea.birth, jabea.nation, jabea.previousClub, jabea.arrived, jabea.onLoan], ['DM', '2006-08-19', 'IRL', 'Provence Rugby', 2025, false]);
  const bib = p.find((x) => x.last === 'El Bibouji')!;
  assert.deepEqual([bib.onLoan, bib.caps, bib.nation], [true, null, 'MAR']);
});

test('effectif en modèles : prêtés ailleurs ignorés, centre de formation ignoré', () => {
  const p = parseSquad(REFF, '2026-2027');
  assert.equal(p.length, 21);
  assert.ok(!p.some((x) => x.last === 'Liufau' || x.last === 'Jeune'));
  const m = p.find((x) => x.last === 'Mallía')!;
  assert.deepEqual([m.first, m.position, m.injured, m.nation, m.caps], ['Juan Cruz', 'AIL', true, 'ARG', null]);
  assert.equal(p.find((x) => x.last === 'Na')!.under20, true);
});

test('joueur listé dans deux clubs : prêt ou arrivée la plus récente', () => {
  const base = { first: 'David', last: 'Ainu’u', position: 'PIL' as const, page: null, birth: '1999-11-20', nation: 'USA', caps: 21, under20: false, previousClub: null, onLoan: false, injured: false };
  const merged = mergeSquads([
    { club: findClub('Toulouse')!, players: [{ ...base, arrived: 2018 }] },
    { club: findClub('UBB')!, players: [{ ...base, arrived: 2026 }] },
  ]);
  assert.deepEqual(merged.map((p) => p.club), ['Bordeaux-Bègles']);
});

test('noms, dates et clubs', () => {
  assert.deepEqual(splitName('Juan Cruz Mallía'), { first: 'Juan Cruz', last: 'Mallía' });
  assert.deepEqual(splitName('Wayan de Benedittis'), { first: 'Wayan', last: 'de Benedittis' });
  assert.equal(parseDate('{{date | |2007|en rugby à XV|âge=oui}}'), null);
  assert.equal(findClub('Paris')!.name, 'Stade Français');
  assert.equal(findClub('Racing Métro 92')!.name, 'Racing 92');
  assert.equal(TOP14_CLUBS.length, 14);
});

test('résultats de la saison et meilleurs marqueurs', () => {
  const r = parseResults(`;; {{1re|journée}}
{{Petit|samedi 5}}
|3||'''Bayonne'''||{{bonus|left|}}'''27'''||{{bonus|right|d}}26||Toulon||2
|8||'''Toulouse||{{bonus|left|o}}'''48'''||{{bonus|right|}}12||Bordeaux Bègles||2
;; {{13e|journée}}
| ||Pau||-||-||Lyon||
== Autre ==
|3||Bayonne||27||26||Toulon||2`);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { round: 1, home: 'Bayonne', away: 'Toulon', homeScore: 27, awayScore: 26, homeTries: 3, awayTries: 2 });
  const s = parseScorers(`===Try scorers===
|-
| 1
| align=left| {{flagdeco|FRA}} [[Christopher Tolofua]]
| align=left| [[Hooker (rugby union)|Hooker]]
| align=left| {{Rut|Montpellier}}
| '''9'''
|-
| rowspan=2| 2
| align=left| {{flagdeco|FRA}} [[Gabin Lorre]]
| align=left| [[Fullback (rugby union)|Fullback]]
| align=left| {{Rut|Lyon}}
| rowspan=2| '''7'''
|-
| align=left| {{flagdeco|FRA}} [[Théo Forner]]
| align=left| [[Wing (rugby union)|Wing]]
| align=left| {{Rut|Perpignan}}
==Awards==`, 'Try scorers');
  assert.deepEqual(s.map((x) => [x.name, x.club, x.tries]), [['christopher tolofua', 'Montpellier', 9], ['gabin lorre', 'Lyon', 7], ['theo forner', 'Perpignan', 7]]);
});

test('cotes : un cadre international vaut plus cher qu’un espoir', () => {
  const at = new Date('2026-12-23');
  const star = skillOf({ birth: '1996-11-15', nation: 'FRA', caps: 68, under20: false, arrived: 2017, position: 'DM' }, { tries: 3, points: 15 }, at);
  const kid = skillOf({ birth: '2007-03-24', nation: 'FRA', caps: 0, under20: true, arrived: 2026, position: 'ARR' }, { tries: 0, points: 0 }, at);
  assert.ok(priceOf(star) >= 35 && priceOf(kid) <= 5, `${priceOf(star)} / ${priceOf(kid)}`);
});

test('décomposition du score : toujours exacte quand elle est possible', () => {
  for (const [score, tries] of [[27, 3], [26, 2], [64, 10], [5, 1], [0, 0], [12, null], [48, 8], [70, 10]] as const) {
    const d = decompose(score, tries, `t${score}`);
    assert.equal(d.tries * 5 + d.conversions * 2 + d.penalties * 3 + d.drops * 3, score, `${score}`);
    assert.ok(d.conversions <= d.tries);
  }
});

const squad = (n = 40) => {
  const pos = ['PIL', 'PIL', 'PIL', 'PIL', 'PIL', 'TAL', 'TAL', 'TAL', '2L', '2L', '2L', '2L', '3L', '3L', '3L', '3L', '3L', '3L', 'DM', 'DM', 'DM', 'DO', 'DO', 'CEN', 'CEN', 'CEN', 'CEN', 'AIL', 'AIL', 'AIL', 'ARR', 'ARR'] as const;
  return pos.slice(0, n).map((position, i) => ({ id: i + 1, position, skill: 0.1 + chance(`s${i}`) * 0.8, nation: 'FRA', caps: 5, seasonTries: 0, seasonPoints: 0 }));
};

test('moteur : 23 joueurs, points cohérents avec le vrai score, résultat reproductible', () => {
  const a = playSide({ players: squad(), score: 31, against: 12, tries: 4 }, 'k', '2026-10-01');
  assert.deepEqual(a, playSide({ players: squad(), score: 31, against: 12, tries: 4 }, 'k', '2026-10-01'));
  assert.equal(a.filter((l) => l.started).length, 15);
  assert.equal(a.length, 23);
  const pts = a.reduce((s, l) => s + l.tries * 5 + l.conversions * 2 + l.penalties * 3 + l.dropGoals * 3, 0);
  assert.ok(pts <= 31 && 31 - pts <= 10 && (31 - pts) % 5 === 0);
  assert.ok(a.every((l) => l.rating >= 2 && l.rating <= 10 && l.minutes > 0));
});

test('moteur : une vraie feuille de match impose la composition et les marqueurs', () => {
  const sheet = [{ playerId: 5, started: true, tries: 2 }, { playerId: 19, started: true, conversions: 3 }, { playerId: 30, started: false, red: 1 }];
  const l = playSide({ players: squad(), score: 16, against: 10, tries: 2, sheet }, 'k', null);
  assert.deepEqual(l.map((x) => x.playerId).sort((a, b) => a - b), [5, 19, 30]);
  assert.equal(l.find((x) => x.playerId === 5)!.tries, 2);
});

test('photo embarquée : 14 clubs complets et tout le calendrier', () => {
  const s = snapshot();
  assert.equal(new Set(s.players.map((p) => p.club)).size, 14);
  assert.equal(s.matches.length, 182);
  for (const c of TOP14_CLUBS) assert.ok(s.players.filter((p) => p.club === c.name).length >= 35, c.name);
});

function freshDb() {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  return db;
}

test('démarrage : vrais joueurs, vraies dates, historique noté ; mises de démonstration remboursées', () => {
  const db = freshDb();
  run(db, "INSERT INTO users (username, password_hash, accepted_terms_at) VALUES ('a','x','x')");
  run(db, "INSERT INTO leagues (name, invite_code, owner_id, max_members, budget, cards_per_season) VALUES ('L','AAAAAA',1,8,500,2)");
  run(db, "INSERT INTO league_members (league_id, user_id, team_name, budget_remaining) VALUES (1,1,'E',470)");
  run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (1,1,1,30)');
  assert.match(bootTop14(db)!, /vrais joueurs/);
  assert.equal(get<{ b: number }>(db, 'SELECT budget_remaining AS b FROM league_members')!.b, 500);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE source IS NULL')!.n, 0);
  assert.ok(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players')!.n > 600);
  assert.equal(get<{ k: string }>(db, 'SELECT first_kickoff AS k FROM gameweeks WHERE number = 1')!.k.slice(0, 10), '2026-09-05');
  assert.ok(get(db, 'SELECT 1 FROM gameweeks WHERE number = 1 AND closed_at IS NOT NULL'));
  assert.ok(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats')!.n > 3500);
  assert.equal(bootTop14(db), null);
  const t = realTable(db);
  assert.equal(t.length, 14);
  assert.ok(t[0].points >= t[13].points && t[0].played >= 12);
});

test('une saison lancée avec des joueurs fictifs n’est pas cassée', () => {
  const db = freshDb();
  run(db, "INSERT INTO users (username, password_hash, accepted_terms_at) VALUES ('a','x','x')");
  run(db, "INSERT INTO leagues (name, invite_code, owner_id, status, max_members, budget, cards_per_season) VALUES ('L','AAAAAA',1,'season',8,500,2)");
  run(db, "INSERT INTO league_members (league_id, user_id, team_name, budget_remaining) VALUES (1,1,'E',470)");
  run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (1,1,1,30)');
  assert.match(bootTop14(db)!, /démonstration/);
  assert.ok(get(db, 'SELECT 1 FROM league_rosters'));
});

test('effectifs : transfert suivi, joueur modifié à la main respecté, départ confirmé après 3 jours', () => {
  const db = freshDb();
  bootTop14(db);
  const s = snapshot();
  const clubs = TOP14_CLUBS.map((c) => c.name);
  const [a, b, c] = s.players.filter((p) => p.page);
  const id = (p: typeof a) => get<{ id: number }>(db, 'SELECT id FROM real_players WHERE wiki_page = ?', [p.page])!.id;
  run(db, "UPDATE real_players SET price = 49, edited = 1 WHERE id = ?", [id(b)]);
  const next = s.players.filter((p) => p !== c).map((p) => (p === a ? { ...p, club: a.club === 'Lyon' ? 'Pau' : 'Lyon' } : p));
  const [ia, ib, ic] = [id(a), id(b), id(c)];
  const day = (n: number) => new Date(Date.UTC(2026, 11, 24 + n));
  const r = applySquads(db, next, clubs, day(0));
  assert.equal(r.moved, 1);
  assert.equal(get<{ club: string }>(db, 'SELECT club FROM real_players WHERE id = ?', [ia])!.club, a.club === 'Lyon' ? 'Pau' : 'Lyon');
  assert.equal(get<{ price: number }>(db, 'SELECT price FROM real_players WHERE id = ?', [ib])!.price, 49);
  assert.equal(get<{ active: number }>(db, 'SELECT active FROM real_players WHERE id = ?', [ic])!.active, 1);
  applySquads(db, next, clubs, day(4));
  assert.equal(get<{ active: number }>(db, 'SELECT active FROM real_players WHERE id = ?', [ic])!.active, 0);
  applySquads(db, s.players, clubs, day(5));
  assert.equal(get<{ active: number }>(db, 'SELECT active FROM real_players WHERE id = ?', [ic])!.active, 1);
});

test('journée réelle : notes dès le match fini, clôture seulement quand tout est joué, horaire figé après le coup d’envoi', () => {
  const db = freshDb();
  bootTop14(db);
  const gw = get<{ n: number }>(db, "SELECT MIN(gameweek) AS n FROM real_matches WHERE status <> 'finished'")!.n;
  const base = Date.now();
  const iso = (h: number) => new Date(base + h * 3600_000).toISOString();
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [iso(-10), gw]);
  run(db, 'UPDATE real_matches SET kickoff = ? WHERE gameweek = ?', [iso(-10), gw]);
  const list = all<{ home: string; away: string }>(db, 'SELECT home, away FROM real_matches WHERE gameweek = ? ORDER BY id', [gw]);
  const m = (i: number, status: SeasonMatch['status'], hs: number | null, as: number | null): SeasonMatch => ({ round: gw, home: list[i].home, away: list[i].away, kickoff: iso(-10), status, homeScore: hs, awayScore: as, homeTries: null, awayTries: null });
  applySeason(db, { players: [], matches: [m(0, 'finished', 24, 17)] }, []);
  assert.ok(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats WHERE gameweek = ?', [gw])!.n > 40);
  assert.equal(roundState(db, gw).ready, false);
  assert.deepEqual(closeReadyRounds(db), []);
  applySeason(db, { players: [], matches: list.map((_, i) => (i === 6 ? m(i, 'postponed', null, null) : m(i, 'finished', 20 + i, 13))) }, []);
  assert.deepEqual(closeReadyRounds(db), [gw]);
  assert.deepEqual(closeReadyRounds(db), []);
  applyMatches(db, [{ ...m(0, 'finished', 24, 17), kickoff: iso(500) }]);
  assert.equal(get<{ k: string }>(db, 'SELECT first_kickoff AS k FROM gameweeks WHERE number = ?', [gw])!.k, iso(-10));
});

test('« CANC » dans la source : date provisoire, pas un match annulé', () => {
  const now = Date.parse('2026-12-28T10:00:00Z');
  const e = (status: string, kickoff: string | null, score: number | null = null, postponed = false) => matchStatus({ status, kickoff, postponed, homeScore: score, awayScore: score }, now);
  assert.equal(e('CANC', '2027-01-23T16:00:00.000Z'), 'scheduled');
  assert.equal(e('CANC', '2026-12-28T08:00:00.000Z'), 'scheduled');
  assert.equal(e('CANC', '2026-12-26T16:00:00.000Z'), 'postponed');
  assert.deepEqual([e('POST', '2027-01-02T15:35:00.000Z'), e('NS', '2027-01-02T15:35:00.000Z', null, true)], ['postponed', 'postponed']);
  assert.deepEqual([e('NS', '2027-01-02T15:35:00.000Z'), e('2H', '2026-12-28T09:00:00.000Z', 12), e('FT', '2026-12-28T07:00:00.000Z', 12), e('FT', '2026-12-28T07:00:00.000Z')], ['scheduled', 'live', 'finished', 'scheduled']);
  // Deux matchs joués, cinq annoncés « CANC » : la journée attend les cinq autres.
  const db = freshDb();
  bootTop14(db);
  const gw = get<{ n: number }>(db, "SELECT MIN(gameweek) AS n FROM real_matches WHERE status <> 'finished'")!.n;
  const kickoff = new Date(Date.now() - 10 * 3600_000).toISOString();
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [kickoff, gw]);
  const list = all<{ home: string; away: string }>(db, 'SELECT home, away FROM real_matches WHERE gameweek = ? ORDER BY id', [gw]);
  const source = (i: number, status: string): SeasonMatch => {
    const s = matchStatus({ status, kickoff, postponed: false, homeScore: i < 2 ? 20 : null, awayScore: i < 2 ? 10 : null });
    return { round: gw, ...list[i], kickoff, status: s, homeScore: i < 2 ? 20 : null, awayScore: i < 2 ? 10 : null, homeTries: null, awayTries: null, provisional: s === 'scheduled' };
  };
  applySeason(db, { players: [], matches: list.map((_, i) => source(i, i < 2 ? 'FT' : 'CANC')) }, []);
  assert.deepEqual([roundState(db, gw).total, roundState(db, gw).finished, roundState(db, gw).ready], [7, 2, false]);
  assert.equal(get<{ n: number }>(db, 'SELECT SUM(provisional) AS n FROM real_matches WHERE gameweek = ?', [gw])!.n, 5);
  applyMatches(db, [source(3, 'NS')].map((m) => ({ ...m, provisional: false })));
  assert.equal(get<{ n: number }>(db, 'SELECT SUM(provisional) AS n FROM real_matches WHERE gameweek = ?', [gw])!.n, 4);
});

test('import manuel prioritaire sur l’estimation, faux résultat futur ignoré', () => {
  const db = freshDb();
  bootTop14(db);
  const m = get<{ id: number; gameweek: number; home: string }>(db, "SELECT * FROM real_matches WHERE status = 'finished' LIMIT 1")!;
  run(db, 'UPDATE real_match_stats SET source = NULL, rating = 9 WHERE gameweek = ? AND player_id IN (SELECT id FROM real_players WHERE club = ?)', [m.gameweek, m.home]);
  computeRealMatch(db, m.id);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats WHERE source IS NULL AND rating = 9')!.n, 23);
  // Une seule note saisie : elle est gardée, le reste de l'équipe est estimé autour.
  const one = get<{ id: number }>(db, 'SELECT s.player_id AS id FROM real_match_stats s JOIN real_players p ON p.id = s.player_id WHERE s.gameweek = ? AND p.club = ? AND s.source IS NULL LIMIT 1', [m.gameweek, m.home])!.id;
  run(db, "UPDATE real_match_stats SET source = 'moteur' WHERE source IS NULL AND player_id <> ?", [one]);
  computeRealMatch(db, m.id);
  assert.deepEqual({ ...get<{ rating: number; source: string | null }>(db, 'SELECT rating, source FROM real_match_stats WHERE player_id = ? AND gameweek = ?', [one, m.gameweek])! }, { rating: 9, source: null });
  const future: SeasonMatch = { round: 20, home: 'Pau', away: 'Lyon', kickoff: '2027-03-27T16:00:00.000Z', status: 'scheduled', homeScore: null, awayScore: null, homeTries: null, awayTries: null };
  const merged = mergeResults([future], [{ round: 20, home: 'Pau', away: 'Lyon', homeScore: 99, awayScore: 0, homeTries: 15, awayTries: 0 }], Date.parse('2026-12-23'));
  assert.equal(merged[0].status, 'scheduled');
});

test('vraie feuille de match : noms retrouvés, notes réservées aux joueurs alignés', () => {
  const db = freshDb();
  bootTop14(db);
  const m = get<{ id: number; gameweek: number; home: string; away: string }>(db, "SELECT * FROM real_matches WHERE status = 'finished' LIMIT 1")!;
  const names = (club: string) => all<{ f: string; l: string }>(db, 'SELECT first_name AS f, last_name AS l FROM real_players WHERE club = ? ORDER BY id LIMIT 20', [club]).map((p, i) => ({ nom: `${p.f} ${p.l.toUpperCase()}`, titulaire: i < 15, essais: i === 3 ? 2 : 0 }));
  assert.throws(() => saveSheet(db, m.id, { domicile: names(m.home).map((x, i) => (i < 9 ? { ...x, nom: 'Zz Inconnu' } : x)), exterieur: names(m.away) }), /reconnu/);
  const r = saveSheet(db, m.id, { domicile: [...names(m.home), { nom: 'Zz Inconnu', titulaire: false }], exterieur: names(m.away) });
  assert.deepEqual([r.rated, r.unknown.length, r.closed], [40, 1, true]);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats s JOIN real_players p ON p.id = s.player_id WHERE s.gameweek = ? AND p.club = ?', [m.gameweek, m.home])!.n, 20);
  assert.equal(computeRealMatch(db, m.id), 0);
});

test('match corrigé dans l’admin : gardé malgré la source, puis rendu à la mise à jour', () => {
  const db = freshDb();
  bootTop14(db);
  const m = get<{ id: number; gameweek: number; home: string; away: string; kickoff: string; home_score: number; away_score: number }>(db, "SELECT * FROM real_matches WHERE status = 'finished' LIMIT 1")!;
  const source: SeasonMatch = { round: m.gameweek, home: m.home, away: m.away, kickoff: m.kickoff, status: 'finished', homeScore: m.home_score, awayScore: m.away_score, homeTries: null, awayTries: null };
  assert.throws(() => editRealMatch(db, m.id, { home_score: 10, home_tries: 3 }), /15 points/);
  editRealMatch(db, m.id, { home_score: 60, home_tries: 8 });
  applyMatches(db, [source]);
  assert.equal(get<{ s: number }>(db, 'SELECT home_score AS s FROM real_matches WHERE id = ?', [m.id])!.s, 60);
  editRealMatch(db, m.id, { auto: true });
  applyMatches(db, [source]);
  assert.equal(get<{ s: number }>(db, 'SELECT home_score AS s FROM real_matches WHERE id = ?', [m.id])!.s, m.home_score);
});

test('admin et appli : retirer tous les joueurs met en pause, recharger le Top 14 remet tout', async () => {
  const db = freshDb();
  bootTop14(db);
  const app = buildApp({ db });
  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: unknown, token?: string) => {
    const r = await app.inject({ method, url, payload: payload as object, headers: token ? { authorization: `Bearer ${token}` } : { 'x-admin-key': 'dev-admin' } });
    return { status: r.statusCode, body: r.json() };
  };
  const total = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players')!.n;
  const any = get<{ id: number; price: number }>(db, 'SELECT id, price FROM real_players WHERE skill IS NOT NULL ORDER BY id LIMIT 1')!;
  await call('PATCH', `/api/admin/players/${any.id}`, { unavailable: true });
  assert.equal(get<{ e: number }>(db, 'SELECT edited AS e FROM real_players WHERE id = ?', [any.id])!.e, 0);
  await call('PATCH', `/api/admin/players/${any.id}`, { price: 77 });
  assert.equal(get<{ e: number }>(db, 'SELECT edited AS e FROM real_players WHERE id = ?', [any.id])!.e, 1);
  assert.equal((await call('POST', '/api/admin/players/reset', { mode: 'prices' })).body.updated, 1);
  assert.equal(get<{ p: number }>(db, 'SELECT price AS p FROM real_players WHERE id = ?', [any.id])!.p, any.price);

  assert.equal((await call('POST', '/api/admin/players/remove-all', { confirm: 'RETIRER TOUS LES JOUEURS' })).body.removed, total);
  assert.match(bootTop14(db)!, /pause/);
  assert.equal((await call('GET', '/api/admin/top14')).body.paused, true);
  const back = await call('POST', '/api/admin/players/reset', { mode: 'top14', confirm: 'REINITIALISER' });
  assert.equal(back.body.added, total);
  assert.equal((await call('GET', '/api/admin/top14')).body.paused, false);
  assert.ok(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats')!.n > 3500);

  const token = (await call('POST', '/api/auth/register', { username: 'spectateur', password: 'motdepasse1', acceptTerms: true })).body.token as string;
  assert.equal((await app.inject({ url: '/api/top14' })).statusCode, 401);
  const o = (await call('GET', '/api/top14', undefined, token)).body;
  assert.equal(o.table.length, 14);
  assert.equal(o.rounds.length, 26);
  assert.ok(o.leaders.ratings.length === 10 && o.leaders.tries.length === 10);
  const round = (await call('GET', '/api/top14/rounds/1', undefined, token)).body;
  assert.equal(round.matches.length, 7);
  const match = (await call('GET', `/api/top14/matches/${round.matches[0].id}`, undefined, token)).body;
  assert.equal(match.home.players.length, 23);
  assert.equal(match.ratings, 'estimées');
  const club = (await call('GET', '/api/top14/clubs/Toulouse', undefined, token)).body;
  assert.ok(club.players.length > 30 && club.matches.length === 26);
  assert.equal((await call('POST', '/api/admin/stats/simulate', { gameweek: 1 })).status, 400);
  await app.close();
});
