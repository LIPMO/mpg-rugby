// Connexion des assistants (MCP) : OAuth 2.1 avec PKCE. L'admin tape sa clé sur une page du serveur ;
// l'assistant ne reçoit qu'un jeton révocable, dont seule l'empreinte est gardée en base.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';
import { all, type Db, get, run } from '../db.ts';

export const SCOPE = 'bremus:admin';
const ACCESS_TTL = 3600;
const REFRESH_DAYS = 90;
const CODE_TTL_MS = 5 * 60_000;
/** Un ancien jeton de renouvellement reste valable peu de temps (réponse perdue, deux appels simultanés). */
const GRACE_MS = 2 * 60_000;

export const mcpUrl = () => `${config.publicUrl}/mcp`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => randomBytes(32).toString('base64url');
/** Change de clé admin = tous les accès donnés avec l'ancienne sont coupés. */
const keyPrint = () => sha(`mcp:${config.adminKey}`).slice(0, 32);
const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString();

export function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export class OAuthError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Adresses de retour admises : les applis Claude et la machine de l'utilisateur. Sans cette liste, un lien piégé
 * pourrait faire envoyer le code d'accès à un site inconnu.
 */
export function redirectAllowed(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.username || u.password || u.hash) return false;
  if (u.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:') return false;
  const hosts = ['claude.ai', 'claude.com', ...(process.env.MCP_REDIRECT_HOSTS ?? '').split(/[\s,;]+/).filter(Boolean)];
  return hosts.includes(u.hostname);
}

export interface McpClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export function registerClient(db: Db, input: { client_name?: unknown; redirect_uris?: unknown }): McpClient {
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  if (!uris.length || uris.length > 10 || !uris.every(redirectAllowed)) throw new OAuthError('invalid_redirect_uri', 'Adresse de retour refusée');
  // Les inscriptions jamais autorisées ne s'accumulent pas.
  run(db, "DELETE FROM mcp_clients WHERE created_at < ? AND id NOT IN (SELECT client_id FROM mcp_grants)", [new Date(Date.now() - 86_400_000).toISOString()]);
  if (get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM mcp_clients')!.n >= 200) throw new OAuthError('temporarily_unavailable', 'Trop de demandes, réessaie plus tard', 429);
  const client = { id: `bremus-${randomBytes(12).toString('hex')}`, name: (typeof input.client_name === 'string' ? input.client_name.trim() : '').slice(0, 80) || 'Assistant', redirectUris: uris };
  run(db, 'INSERT INTO mcp_clients (id, name, redirect_uris) VALUES (?, ?, ?)', [client.id, client.name, JSON.stringify(uris)]);
  return client;
}

export function getClient(db: Db, id: string): McpClient | null {
  const r = get<{ id: string; name: string; redirect_uris: string }>(db, 'SELECT * FROM mcp_clients WHERE id = ?', [id]);
  return r ? { id: r.id, name: r.name, redirectUris: JSON.parse(r.redirect_uris) as string[] } : null;
}

/** Pour une adresse locale, le port peut changer d'une connexion à l'autre (RFC 8252). */
function redirectMatches(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  const strip = (s: string) => {
    const u = new URL(s);
    return u.protocol === 'http:' ? `${u.hostname}${u.pathname}${u.search}` : null;
  };
  try {
    const wanted = strip(uri);
    return wanted !== null && registered.some((r) => strip(r) === wanted);
  } catch {
    return false;
  }
}

export interface AuthorizeRequest {
  client: McpClient;
  redirectUri: string;
  state: string | null;
  challenge: string;
}

/** Vérifie une demande d'autorisation. Une erreur ici s'affiche sur la page : on ne redirige jamais vers une adresse douteuse. */
export function checkAuthorize(db: Db, q: Record<string, string | undefined>): AuthorizeRequest {
  const client = q.client_id ? getClient(db, q.client_id) : null;
  if (!client) throw new OAuthError('invalid_client', 'Cette demande de connexion est inconnue ou trop ancienne. Relance la connexion depuis Claude.');
  if (!q.redirect_uri || !redirectAllowed(q.redirect_uri) || !redirectMatches(client.redirectUris, q.redirect_uri)) throw new OAuthError('invalid_request', 'Adresse de retour inattendue : connexion refusée.');
  if (q.response_type !== 'code') throw new OAuthError('unsupported_response_type', 'Type de connexion non pris en charge.');
  if (q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? '')) throw new OAuthError('invalid_request', 'Connexion non sécurisée (PKCE manquant) : refusée.');
  if (q.resource && q.resource.replace(/\/$/, '') !== mcpUrl() && q.resource.replace(/\/$/, '') !== config.publicUrl) throw new OAuthError('invalid_target', 'Cette connexion vise un autre serveur.');
  return { client, redirectUri: q.redirect_uri, state: q.state ?? null, challenge: q.code_challenge! };
}

const codes = new Map<string, { clientId: string; redirectUri: string; challenge: string; expires: number }>();

export function issueCode(r: AuthorizeRequest): string {
  for (const [k, c] of codes) if (c.expires < Date.now()) codes.delete(k);
  const code = token();
  codes.set(sha(code), { clientId: r.client.id, redirectUri: r.redirectUri, challenge: r.challenge, expires: Date.now() + CODE_TTL_MS });
  return code;
}

function tokens(access: string, refresh: string) {
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: SCOPE };
}

export function exchangeCode(db: Db, b: Record<string, string | undefined>) {
  const key = sha(b.code ?? '');
  const c = codes.get(key);
  codes.delete(key);
  if (!c || c.expires < Date.now() || c.clientId !== b.client_id || (b.redirect_uri !== undefined && b.redirect_uri !== c.redirectUri)) throw new OAuthError('invalid_grant', 'Code invalide ou expiré');
  if (!b.code_verifier || createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) throw new OAuthError('invalid_grant', 'Vérification PKCE échouée');
  const [access, refresh] = [token(), token()];
  run(db, 'INSERT INTO mcp_grants (client_id, key_print, access_hash, access_expires, refresh_hash) VALUES (?, ?, ?, ?, ?)', [c.clientId, keyPrint(), sha(access), inSeconds(ACCESS_TTL), sha(refresh)]);
  return tokens(access, refresh);
}

interface GrantRow {
  id: number;
  client_id: string;
  key_print: string;
  refresh_hash: string;
  previous_refresh: string | null;
  rotated_at: string | null;
  created_at: string;
  last_used_at: string | null;
}

export function refreshGrant(db: Db, b: Record<string, string | undefined>) {
  const h = sha(b.refresh_token ?? '');
  const g = get<GrantRow>(db, 'SELECT * FROM mcp_grants WHERE refresh_hash = ? OR previous_refresh = ?', [h, h]);
  if (!g || g.client_id !== b.client_id || g.key_print !== keyPrint()) throw new OAuthError('invalid_grant', 'Accès expiré ou révoqué');
  if (g.refresh_hash !== h && Date.now() - new Date(g.rotated_at ?? 0).getTime() > GRACE_MS) {
    // Un vieux jeton réutilisé peut avoir été volé : tout l'accès est coupé.
    run(db, 'DELETE FROM mcp_grants WHERE id = ?', [g.id]);
    throw new OAuthError('invalid_grant', 'Accès expiré ou révoqué');
  }
  if (Date.now() - new Date(g.last_used_at ?? g.created_at).getTime() > REFRESH_DAYS * 86_400_000) {
    run(db, 'DELETE FROM mcp_grants WHERE id = ?', [g.id]);
    throw new OAuthError('invalid_grant', 'Accès expiré');
  }
  const [access, refresh] = [token(), token()];
  const now = new Date().toISOString();
  run(db, 'UPDATE mcp_grants SET access_hash = ?, access_expires = ?, previous_refresh = ?, refresh_hash = ?, rotated_at = ?, last_used_at = ? WHERE id = ?', [
    sha(access), inSeconds(ACCESS_TTL), g.refresh_hash, sha(refresh), now, now, g.id,
  ]);
  return tokens(access, refresh);
}

/** Nom de l'assistant connecté, ou null si le jeton ne vaut rien. */
export function checkAccess(db: Db, bearer: string): { grantId: number; name: string } | null {
  const g = get<{ id: number; access_expires: string; name: string; last_used_at: string | null }>(
    db, 'SELECT g.id, g.access_expires, g.last_used_at, c.name FROM mcp_grants g JOIN mcp_clients c ON c.id = g.client_id WHERE g.access_hash = ? AND g.key_print = ?', [sha(bearer), keyPrint()]);
  if (!g || g.access_expires < new Date().toISOString()) return null;
  if (!g.last_used_at || Date.now() - new Date(g.last_used_at).getTime() > 60_000) run(db, 'UPDATE mcp_grants SET last_used_at = ? WHERE id = ?', [new Date().toISOString(), g.id]);
  return { grantId: g.id, name: g.name };
}

export function listGrants(db: Db) {
  return all(db, 'SELECT g.id, c.name, g.created_at, g.last_used_at FROM mcp_grants g JOIN mcp_clients c ON c.id = g.client_id ORDER BY g.id DESC');
}

export function revokeGrant(db: Db, id: number): boolean {
  return run(db, 'DELETE FROM mcp_grants WHERE id = ?', [id]).changes > 0;
}
