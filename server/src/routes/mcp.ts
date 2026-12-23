// MCP de Mon Brémus : https://<serveur>/mcp, à ajouter dans Claude comme connecteur personnalisé.
// La connexion se fait sur /oauth/authorize avec la clé admin (jamais transmise à l'assistant).
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { notFound } from '../errors.ts';
import { audit } from '../services/adminConsole.ts';
import { checkAccess, checkAuthorize, exchangeCode, issueCode, listGrants, mcpUrl, OAuthError, refreshGrant, registerClient, revokeGrant, sameSecret, SCOPE, type AuthorizeRequest } from '../mcp/oauth.ts';
import { answer, PROTOCOLS, rpcError, type RpcMessage } from '../mcp/protocol.ts';
import type { RouteModule } from './context.ts';

const ipOf = (req: FastifyRequest) => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const strings = (o: unknown): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'));

const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#120c09 radial-gradient(900px 500px at 50% -10%,rgba(245,165,36,.22),transparent);color:#f7ede2;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:430px;padding:28px;border-radius:26px;background:rgba(255,244,230,.07);border:1px solid rgba(255,235,210,.16);box-shadow:0 30px 80px rgba(0,0,0,.45)}
h1{font-size:23px;line-height:1.25;margin:0 0 8px}p,li{color:#d9c8b6;margin:0 0 12px}ul{padding-left:20px;margin:0 0 14px}b{color:#fff}small{color:#a8968a}
label{display:block;font-weight:600;margin:16px 0 6px}input{width:100%;padding:13px 14px;border-radius:14px;border:1px solid rgba(255,235,210,.22);background:rgba(0,0,0,.32);color:#fff;font:inherit}
input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #f5a524;outline-offset:2px}
button{width:100%;margin-top:16px;padding:14px;border:0;border-radius:14px;background:#f5a524;color:#241503;font:inherit;font-weight:700;cursor:pointer}
a{display:block;text-align:center;margin-top:14px;color:#d9c8b6}.err{padding:11px 14px;border-radius:12px;background:rgba(180,35,44,.32);border:1px solid rgba(255,120,120,.4);color:#ffe1e1}`;

function page(reply: FastifyReply, status: number, body: string, formTarget = '') {
  return reply
    .status(status)
    .headers({
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${formTarget ? ` ${formTarget}` : ''}; frame-ancestors 'none'; base-uri 'none'`,
      'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow',
    })
    .type('text/html; charset=utf-8')
    .send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connexion — Mon Brémus</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`);
}

const withParams = (uri: string, params: Record<string, string | null>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
};

function authorizePage(reply: FastifyReply, r: AuthorizeRequest, q: Record<string, string | undefined>, error?: string) {
  const target = new URL(r.redirectUri);
  const hidden = ['response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'scope', 'resource']
    .filter((k) => q[k] !== undefined)
    .map((k) => `<input type="hidden" name="${k}" value="${esc(q[k]!)}">`)
    .join('');
  return page(
    reply, error ? 401 : 200,
    `<h1>🏉 Connecter ${esc(r.client.name)} à Mon Brémus</h1>
<p>L’assistant pourra :</p>
<ul><li>voir l’état du serveur, les statistiques, le journal et les signalements ;</li><li><b>mettre à jour</b>, redémarrer et sauvegarder le jeu ;</li><li>publier une annonce ou passer en maintenance.</li></ul>
<p><small>Il ne verra ni ta clé, ni les mots de passe, ni les messages privés. Tu peux couper l’accès à tout moment dans /admin. Retour vers : <b>${esc(target.host)}</b></small></p>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/oauth/authorize">${hidden}
<label for="cle">Clé admin du serveur</label><input id="cle" name="cle" type="password" autocomplete="off" required autofocus>
<button type="submit">Autoriser</button></form>
<a href="${esc(withParams(r.redirectUri, { error: 'access_denied', state: r.state }))}">Refuser</a>`,
    target.origin,
  );
}

export const register: RouteModule = (app, ctx) => {
  const { db, rateLimit, requireAdmin } = ctx;

  // ---------- Découverte ----------
  const resource = async () => ({
    resource: mcpUrl(),
    resource_name: 'Mon Brémus',
    authorization_servers: [config.publicUrl],
    bearer_methods_supported: ['header'],
    scopes_supported: [SCOPE],
  });
  app.get('/.well-known/oauth-protected-resource', resource);
  app.get('/.well-known/oauth-protected-resource/mcp', resource);
  app.get('/.well-known/oauth-authorization-server', async () => ({
    issuer: config.publicUrl,
    authorization_endpoint: `${config.publicUrl}/oauth/authorize`,
    token_endpoint: `${config.publicUrl}/oauth/token`,
    registration_endpoint: `${config.publicUrl}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
  }));

  // ---------- Connexion (formulaires : analyse limitée à ces routes) ----------
  app.register(async (scope) => {
    scope.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16 * 1024 }, (_req, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(String(body)))),
    );
    scope.setErrorHandler((err, req, reply) => {
      const status = err instanceof OAuthError ? err.status : ((err as { statusCode?: number }).statusCode ?? 500);
      if (status >= 500) app.log.error(err);
      const message = status >= 500 ? 'Erreur du serveur' : (err as Error).message;
      if (req.url.startsWith('/oauth/authorize')) return page(reply, status, `<h1>Connexion impossible</h1><p class="err" role="alert">${esc(message)}</p>`);
      return reply.status(status).header('cache-control', 'no-store').send({ error: err instanceof OAuthError ? err.code : status === 429 ? 'temporarily_unavailable' : 'server_error', error_description: message });
    });

    scope.post('/oauth/register', async (req, reply) => {
      rateLimit(req, 'mcp-inscription', 20, 60 * 60_000);
      const c = registerClient(db, (req.body ?? {}) as Record<string, unknown>);
      return reply.status(201).header('cache-control', 'no-store').send({
        client_id: c.id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: c.name, redirect_uris: c.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE,
      });
    });

    scope.get('/oauth/authorize', async (req, reply) => {
      const q = strings(req.query);
      return authorizePage(reply, checkAuthorize(db, q), q);
    });

    scope.post('/oauth/authorize', async (req, reply) => {
      const b = strings(req.body);
      const r = checkAuthorize(db, b);
      rateLimit(req, 'mcp-cle', 8, 15 * 60_000);
      if (!sameSecret(b.cle ?? '', config.adminKey)) {
        audit(db, 'Connexion d’un assistant refusée (mauvaise clé)', r.client.name, null, ipOf(req));
        return authorizePage(reply, r, b, 'Clé admin incorrecte.');
      }
      audit(db, 'Assistant connecté (MCP)', r.client.name, { retour: new URL(r.redirectUri).host }, ipOf(req));
      return reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer').redirect(withParams(r.redirectUri, { code: issueCode(r), state: r.state }), 302);
    });

    scope.post('/oauth/token', async (req, reply) => {
      rateLimit(req, 'mcp-jeton', 300, 10 * 60_000);
      const b = strings(req.body);
      reply.header('cache-control', 'no-store');
      if (b.grant_type === 'authorization_code') return exchangeCode(db, b);
      if (b.grant_type === 'refresh_token') return refreshGrant(db, b);
      throw new OAuthError('unsupported_grant_type', 'Type de jeton non pris en charge');
    });
  });

  // ---------- MCP ----------
  /** Assistant connecté, ou null après avoir répondu 401 (ce qui lance la connexion côté client). */
  const connected = (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization ?? '';
    const access = h.startsWith('Bearer ') ? checkAccess(db, h.slice(7).trim()) : null;
    if (access) return access;
    if (h) rateLimit(req, 'mcp-refus', 200, 10 * 60_000);
    reply
      .status(401)
      .header('www-authenticate', `Bearer ${h ? 'error="invalid_token", ' : ''}resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`)
      .send({ error: 'Connexion requise' });
    return null;
  };

  app.post('/mcp', async (req, reply) => {
    const access = connected(req, reply);
    if (!access) return reply;
    reply.header('cache-control', 'no-store');
    const v = req.headers['mcp-protocol-version'];
    if (typeof v === 'string' && !PROTOCOLS.includes(v)) return reply.status(400).send(rpcError(null, -32600, `Version de protocole non prise en charge : ${v.slice(0, 20)}`));
    const context = {
      app, db, client: access.name, ip: ipOf(req),
      limit: (key: string, max: number, windowMs: number) => rateLimit(req, key, max, windowMs),
    };
    const batch = Array.isArray(req.body);
    const messages = (batch ? req.body : [req.body]) as RpcMessage[];
    if (!messages.length || messages.length > 20) return reply.status(400).send(rpcError(null, -32600, 'Requête invalide'));
    const answers: object[] = [];
    for (const m of messages) {
      const a = await answer(m, context);
      if (a) answers.push(a);
    }
    if (!answers.length) return reply.status(202).send();
    return reply.send(batch ? answers : answers[0]);
  });
  // Pas de flux permanent ni de session : chaque appel se suffit à lui-même.
  const noStream = async (req: FastifyRequest, reply: FastifyReply) => (connected(req, reply) ? reply.status(405).header('allow', 'POST').send({ error: 'Méthode non prise en charge' }) : reply);
  app.get('/mcp', noStream);
  app.delete('/mcp', noStream);

  // ---------- Page admin : assistants connectés ----------
  app.get('/api/admin/mcp', async (req) => {
    requireAdmin(req);
    return { url: mcpUrl(), secure: config.publicUrl.startsWith('https://'), connexions: listGrants(db) };
  });
  app.delete('/api/admin/mcp/:id', async (req) => {
    requireAdmin(req);
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    if (!revokeGrant(db, id)) throw notFound('Accès introuvable');
    audit(db, 'Assistant déconnecté (MCP)', `#${id}`, null, ipOf(req));
    return { revoked: id };
  });
};
