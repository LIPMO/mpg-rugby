// Lecture des pages Wikipédia (fr) : effectifs des clubs et résultats de la saison. Fonctions pures, sans réseau.
import type { Position } from '../rules/constants.ts';
import { type Club, findClub, foldName } from './clubs.ts';

export interface WikiPlayer {
  first: string;
  last: string;
  position: Position;
  /** Titre de la page Wikipédia du joueur (null s'il n'en a pas). */
  page: string | null;
  birth: string | null; // AAAA-MM-JJ
  nation: string | null; // code à 3 lettres
  /** Sélections en équipe nationale ; null = international sans nombre connu ; 0 = aucune. */
  caps: number | null;
  under20: boolean;
  previousClub: string | null;
  arrived: number | null;
  /** Prêté AU club (arrive de son club d'origine). */
  onLoan: boolean;
  injured: boolean;
}

export interface WikiMatch {
  round: number;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  homeTries: number | null;
  awayTries: number | null;
}

const POSITION_WORDS: [RegExp, Position][] = [
  [/pilier/, 'PIL'],
  [/talonneur/, 'TAL'],
  [/deuxieme|2e ligne|seconde ligne/, '2L'],
  [/troisieme|3e ligne/, '3L'],
  [/melee/, 'DM'],
  [/ouverture/, 'DO'],
  [/centre/, 'CEN'],
  [/ailier/, 'AIL'],
  [/arriere/, 'ARR'],
];
const REFF_POSITIONS: Record<string, Position> = {
  p: 'PIL', pg: 'PIL', pd: 'PIL', t: 'TAL', '2l': '2L', '3l': '3L', '3la': '3L', '3lc': '3L', '3lp': '3L', n8: '3L', fl: '3L', tl: '3L',
  m: 'DM', dm: 'DM', o: 'DO', do: 'DO', c: 'CEN', ce: 'CEN', a: 'AIL', ai: 'AIL', ar: 'ARR', arr: 'ARR',
};

export function positionFromHeading(text: string): Position | null {
  const t = foldName(text);
  return POSITION_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}

const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
};

const NATION_NAMES: Record<string, string> = {
  france: 'FRA', georgie: 'GEO', espagne: 'ESP', argentine: 'ARG', tonga: 'TGA', maroc: 'MAR', angleterre: 'ENG', ecosse: 'SCO',
  'pays de galles': 'WAL', irlande: 'IRL', italie: 'ITA', australie: 'AUS', 'nouvelle zelande': 'NZL', 'afrique du sud': 'RSA', fidji: 'FIJ', samoa: 'SAM',
  roumanie: 'ROU', portugal: 'POR', allemagne: 'GER', belgique: 'BEL', 'pays bas': 'NED', 'etats unis': 'USA', canada: 'CAN', uruguay: 'URU', chili: 'CHI',
  japon: 'JPN', namibie: 'NAM', senegal: 'SEN', 'cote d ivoire': 'CIV', cameroun: 'CMR', suisse: 'SUI', russie: 'RUS', ukraine: 'UKR', moldavie: 'MDA',
  zimbabwe: 'ZIM', kenya: 'KEN', madagascar: 'MAD', tunisie: 'TUN', algerie: 'ALG', pologne: 'POL', tchequie: 'CZE', bresil: 'BRA', 'hong kong': 'HKG',
  'burkina faso': 'BUR', gabon: 'GAB', congo: 'CGO', mali: 'MLI', nigeria: 'NGR', croatie: 'CRO', suede: 'SWE', paraguay: 'PAR', colombie: 'COL',
};
const NATION_CODES: Record<string, string> = {
  FJI: 'FIJ', TON: 'TGA', ROM: 'ROU', ALL: 'GER', DEU: 'GER', ZAF: 'RSA', SUD: 'RSA', NLD: 'NED', PRT: 'POR', CHE: 'SUI', URY: 'URU', CHL: 'CHI', WSM: 'SAM', GAL: 'WAL', ECO: 'SCO', ANG: 'ENG', RDC: 'COD', MOL: 'MDA', JAP: 'JPN', FR: 'FRA',
};

export function nationCode(raw: string): string | null {
  const m = /\{\{\s*([^}|]+)/.exec(raw);
  const v = (m ? m[1] : raw).replace(/-d$/i, '').replace(/\s+rugby$/i, '').replace(/^Pays\s+/i, '').trim();
  if (/^[A-Z]{2,3}$/.test(v)) return NATION_CODES[v] ?? v;
  return NATION_NAMES[foldName(v)] ?? null;
}

/** Texte lisible : sans références, commentaires, modèles ni mise en forme ; les liens gardent leur libellé. */
export function plain(s: string): string {
  let t = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/\[\[(?:Fichier|File|Image):[^\]]*\]\]/gi, '');
  for (let i = 0; i < 6 && /\{\{[^{}]*\}\}/.test(t); i++) t = t.replace(/\{\{[^{}]*\}\}/g, '');
  return t
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstLink(s: string): { page: string; label: string } | null {
  const m = /\[\[(?!Fichier:|File:|Image:)([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/i.exec(s);
  return m ? { page: m[1].trim().replace(/_/g, ' '), label: (m[2] ?? m[1]).trim() } : null;
}

export function parseDate(raw: string): string | null {
  const m = /\{\{\s*(?:date|naissance|date de naissance)[^|}]*\|([^}]*)\}\}/i.exec(raw);
  if (!m) return null;
  const parts = m[1].split('|').map((x) => x.trim());
  let d: number, mo: number, y: number;
  if (/^\d{1,2}(er)?$/.test(parts[0]) && parts.length >= 3) {
    d = parseInt(parts[0], 10);
    mo = /^\d+$/.test(parts[1]) ? Number(parts[1]) : (MONTHS[foldName(parts[1])] ?? 0);
    y = Number(parts[2]);
  } else {
    const t = /^(\d{1,2})(?:er)?\s+(\S+)\s+(\d{4})/.exec(parts[0]);
    if (!t) return null;
    d = Number(t[1]);
    mo = MONTHS[foldName(t[2])] ?? 0;
    y = Number(t[3]);
  }
  if (!(y > 1960 && y < 2020 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseCaps(raw: string): { caps: number | null; under20: boolean } {
  const under20 = /-\s?(18|19|20)\b/.test(raw);
  const n = /(\d{1,3})\s*\(\s*\d*\s*\)/.exec(plain(raw));
  if (n) return { caps: Number(n[1]), under20 };
  if (under20) return { caps: 0, under20 };
  // {{FRA-d}}, {{Maroc rugby}} : international, sans le nombre de sélections.
  if (/\{\{\s*[^}|]*(-d|rugby)\s*(\|[^}]*)?\}\}/i.test(raw)) return { caps: null, under20 };
  return { caps: 0, under20 };
}

/** Prénoms composés écrits sans trait d'union. */
const DOUBLE_FIRST = /^(?:pita gus|(?:juan|jose|jean|maria|luis|carlos|tomas|mateo|lucas|pierre|santiago) (?:cruz|martin|ignacio|pablo|manuel|bautista|maria|luis|jose|luc|pierre|marc|baptiste|francois|philippe|paul|henri|carlos|andres|sebastian))$/;

export function splitName(full: string): { first: string; last: string } {
  const parts = full.replace(/\s*\([^)]*\)\s*$/, '').trim().split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0] };
  if (parts.length >= 3 && DOUBLE_FIRST.test(foldName(`${parts[0]} ${parts[1]}`))) {
    return { first: `${parts[0]} ${parts[1]}`, last: parts.slice(2).join(' ') };
  }
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

function year(raw: string | undefined): number | null {
  const m = /\b(20[0-3]\d|199\d)\b/.exec(plain(raw ?? ''));
  return m ? Number(m[1]) : null;
}

/** Section « Effectif » de la saison : la première dont le titre parle d'effectif et qui contient des joueurs. */
function squadSections(wikitext: string, season: string): string[] {
  const lines = wikitext.split('\n');
  const sections: { title: string; body: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = /^(=+)\s*(.*?)\s*\1\s*$/.exec(lines[i]);
    if (!h || !/effectif/i.test(h[2]) || /formation|espoir|f[ée]minin/i.test(h[2])) continue;
    let j = i + 1;
    while (j < lines.length && !/^==/.test(lines[j])) j++;
    sections.push({ title: h[2], body: lines.slice(i + 1, j).join('\n') });
  }
  const years = [season, season.replace('-', '/'), season.replace('-', '–')];
  return sections
    .map((s, i) => ({ ...s, rank: (years.some((y) => s.title.includes(y)) ? 0 : /20\d\d/.test(s.title) ? 2 : 1) * 100 + i }))
    .sort((a, b) => a.rank - b.rank)
    .map((s) => s.body);
}

/** Découpe {{Modèle|a=b|c=[[x|y]]}} en champs, sans couper dans les liens et modèles imbriqués. */
function templateFields(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0;
  let cur = '';
  const parts: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '[[' || two === '{{') depth++;
    if (two === ']]' || two === '}}') depth--;
    if (body[i] === '|' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += body[i];
  }
  parts.push(cur);
  for (const p of parts) {
    const eq = p.indexOf('=');
    if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return out;
}

function templates(text: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`\\{\\{\\s*${name}\\s*\\|`, 'gi');
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      const two = text.slice(i, i + 2);
      if (two === '{{') { depth++; i += 2; } else if (two === '}}') { depth--; i += 2; } else i++;
    }
    out.push(text.slice(start, i - 2));
  }
  return out;
}

function parseReff(section: string): WikiPlayer[] {
  const out: WikiPlayer[] = [];
  for (const body of templates(section, 'Reff joueur')) {
    const f = templateFields(body);
    const position = REFF_POSITIONS[(f.pos ?? '').toLowerCase().trim()];
    const last = plain(f.nom ?? '');
    // « note=Prêt » : le joueur est prêté à un autre club cette saison.
    if (!position || !last || /pr[êe]t/i.test(plain(f.note ?? ''))) continue;
    const first = plain(f['prénom'] ?? f.prenom ?? '');
    const link = firstLink(f.nom ?? '');
    const d = Number(f.jour), mo = Number(f.mois), y = Number(f.an);
    const sel = f.sel ?? '-';
    out.push({
      first, last, position,
      page: link?.page ?? (f.dab ? `${first} ${last} (${f.dab})` : `${first} ${last}`),
      birth: y > 1960 && mo && d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null,
      nation: nationCode(f.nat ?? ''),
      ...parseCaps(sel),
      previousClub: /form[ée] au club/i.test(plain(f['ancien club'] ?? '')) ? null : plain(f['ancien club'] ?? '') || null,
      arrived: null,
      onLoan: false,
      injured: /oui/i.test(f.bless ?? ''),
    });
  }
  return out;
}

function parseTable(section: string): WikiPlayer[] {
  const out: WikiPlayer[] = [];
  let position: Position | null = null;
  let cells: string[] = [];
  const flush = () => {
    if (position && cells.length >= 3) {
      const link = firstLink(cells[0]);
      const name = (link?.label ?? plain(cells[0])).trim();
      if (name && !/^nom$/i.test(name) && /[a-zà-ÿ]/i.test(name)) {
        const { first, last } = splitName(plain(name));
        const prev = plain(cells[4] ?? '');
        out.push({
          first, last, position,
          page: link?.page ?? null,
          birth: parseDate(cells[1]),
          nation: nationCode(cells[2]),
          ...parseCaps(cells[3] ?? '-'),
          previousClub: !prev || prev === '-' || /form[ée] au club/i.test(prev) ? null : prev,
          arrived: year(cells[5]),
          onLoan: /\{\{\s*pr[êe]t/i.test(cells[0]),
          injured: /bless/i.test(cells[0]),
        });
      }
    }
    cells = [];
  };
  for (const raw of section.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('|-') || line.startsWith('|}') || line.startsWith('{|')) {
      flush();
    } else if (line.startsWith('!')) {
      flush();
      if (/colspan/i.test(line)) position = positionFromHeading(plain(line.replace(/^!\s*[^|]*\|/, ''))) ?? position;
    } else if (line.startsWith('|') && !line.startsWith('|+')) {
      if (/colspan/i.test(line) && positionFromHeading(plain(line.replace(/^\|\s*[^|]*\|/, '')))) {
        flush();
        position = positionFromHeading(plain(line.replace(/^\|\s*[^|]*\|/, '')));
      } else cells.push(...line.slice(1).split('||').map((c) => c.trim()));
    } else if (cells.length) cells[cells.length - 1] += ` ${line}`;
  }
  flush();
  return out;
}

export function parseSquad(wikitext: string, season: string): WikiPlayer[] {
  for (const section of squadSections(wikitext, season)) {
    const players = /\{\{\s*Reff joueur/i.test(section) ? parseReff(section) : parseTable(section);
    if (players.length >= 20) return players;
  }
  return [];
}

export interface SquadEntry extends WikiPlayer {
  club: string;
}

/** Un joueur listé dans deux clubs (page pas à jour, prêt) n'est gardé que dans le bon : prêt d'abord, puis arrivée la plus récente. */
export function mergeSquads(squads: { club: Club; players: WikiPlayer[] }[]): SquadEntry[] {
  const byKey = new Map<string, SquadEntry>();
  const score = (p: SquadEntry) => (p.onLoan ? 10_000 : 0) + (p.arrived ?? 0);
  for (const { club, players } of squads) {
    for (const p of players) {
      const entry: SquadEntry = { ...p, club: club.name };
      const key = `${foldName(`${p.first} ${p.last}`)}|${p.birth ?? ''}`;
      const other = byKey.get(key);
      if (!other || score(entry) > score(other)) byKey.set(key, entry);
    }
  }
  return [...byKey.values()];
}

/** Résultats journée par journée de la page « Championnat de France de rugby à XV <saison> ». */
export function parseResults(wikitext: string): WikiMatch[] {
  const out: WikiMatch[] = [];
  let round = 0;
  for (const raw of wikitext.split('\n')) {
    const h = /\{\{\s*(\d{1,2})(?:re|er|e|ème)?\s*\|\s*journ[ée]e/i.exec(raw);
    if (h) {
      round = Number(h[1]);
      continue;
    }
    if (/^==/.test(raw)) round = 0;
    if (!round || !raw.startsWith('|') || !raw.includes('||')) continue;
    const c = raw.slice(1).split('||').map((x) => plain(x));
    if (c.length < 6) continue;
    const home = findClub(c[1]);
    const away = findClub(c[4]);
    const hs = /^\d{1,3}$/.exec(c[2]);
    const as = /^\d{1,3}$/.exec(c[3]);
    if (!home || !away || !hs || !as) continue;
    const tries = (v: string) => (/^\d{1,2}$/.test(v) ? Number(v) : null);
    out.push({ round, home: home.name, away: away.name, homeScore: Number(c[2]), awayScore: Number(c[3]), homeTries: tries(c[0]), awayTries: tries(c[5]) });
  }
  return out;
}

/** Meilleurs marqueurs de la page anglaise : { nom replié → points ou essais }. */
export function parseScorers(wikitext: string, section: 'Points scorers' | 'Try scorers'): { name: string; club: string; tries: number; points: number }[] {
  const start = wikitext.indexOf(`===${section}===`);
  if (start < 0) return [];
  const end = wikitext.indexOf('\n==', start + 10);
  const body = wikitext.slice(start, end < 0 ? undefined : end);
  const out: { name: string; club: string; tries: number; points: number }[] = [];
  let lastNumbers: number[] = [];
  for (const row of body.split(/\n\|-/)) {
    const link = firstLink(row.replace(/\[\[[^\]]*\(rugby union\)\|(?:Hooker|Fullback|Prop|Lock|Flanker|Number 8|Scrum-half|Fly-half|Centre|Wing)[^\]]*\]\]/gi, ''));
    const team = /\{\{\s*Rut\s*\|\s*([^}|]+)/i.exec(row);
    const club = findClub(team?.[1]);
    if (!link || !club) continue;
    const numbers = [...row.matchAll(/^\|\s*(?:rowspan\s*=\s*"?\d+"?\s*\|)?\s*'{0,3}(\d{1,3})'{0,3}\s*$/gm)].map((m) => Number(m[1]));
    if (section === 'Points scorers') {
      const v = numbers.slice(-5);
      if (v.length === 5) out.push({ name: foldName(link.label), club: club.name, tries: v[0], points: v[4] });
    } else {
      // Les ex æquo partagent une cellule (rowspan) : on reprend le nombre de la ligne précédente.
      const v = numbers.length ? numbers : lastNumbers;
      if (numbers.length) lastNumbers = numbers;
      if (v.length) out.push({ name: foldName(link.label), club: club.name, tries: v[v.length - 1], points: 0 });
    }
  }
  return out;
}
