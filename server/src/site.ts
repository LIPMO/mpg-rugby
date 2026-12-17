// Site de présentation public : accueil, règles, FAQ, installation, pages légales, SEO.
// Chaque page est un fragment HTML (server/public/site/pages/<slug>.html) entouré ici d'un gabarit commun
// (balises SEO, en-tête, pied de page). Le jeu lui-même est servi sous /jouer/, l'administration sous /admin.
// Conventions détaillées : docs/SITE.md
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.ts';

const siteDir = resolve(new URL('../public/site', import.meta.url).pathname);
const pagesDir = join(siteDir, 'pages');

/** Date de dernière modification des textes légaux (à changer quand on les modifie). */
export const DATE_MAJ_LEGAL = '17 décembre 2026';

interface PageDef {
  slug: string;
  path: string;
  /** Libellé court pour le fil d'Ariane. */
  label: string;
  priority: number;
  changefreq: 'weekly' | 'monthly' | 'yearly';
}

export const PAGES: PageDef[] = [
  { slug: 'accueil', path: '/', label: 'Accueil', priority: 1, changefreq: 'weekly' },
  { slug: 'regles', path: '/regles', label: 'Règles du jeu', priority: 0.9, changefreq: 'monthly' },
  { slug: 'installer', path: '/installer', label: 'Installer', priority: 0.8, changefreq: 'monthly' },
  { slug: 'faq', path: '/faq', label: 'FAQ', priority: 0.8, changefreq: 'monthly' },
  { slug: 'a-propos', path: '/a-propos', label: 'À propos', priority: 0.6, changefreq: 'monthly' },
  { slug: 'credits-photos', path: '/credits-photos', label: 'Crédits photos', priority: 0.2, changefreq: 'yearly' },
  { slug: 'mentions-legales', path: '/mentions-legales', label: 'Mentions légales', priority: 0.3, changefreq: 'yearly' },
  { slug: 'cgu', path: '/cgu', label: 'Conditions d’utilisation', priority: 0.3, changefreq: 'yearly' },
  { slug: 'confidentialite', path: '/confidentialite', label: 'Confidentialité', priority: 0.3, changefreq: 'yearly' },
  { slug: 'cookies', path: '/cookies', label: 'Cookies', priority: 0.2, changefreq: 'yearly' },
  { slug: 'suppression-compte', path: '/suppression-compte', label: 'Supprimer son compte', priority: 0.3, changefreq: 'yearly' },
];

/** Anciennes adresses (pages légales de la v0.1, liens des anciennes versions de l'appli). */
const REDIRECTIONS: Record<string, string> = {
  '/legal/terms.html': '/cgu',
  '/legal/privacy.html': '/confidentialite',
  '/legal/delete-account.html': '/suppression-compte',
  '/conditions': '/cgu',
  '/confidentialité': '/confidentialite',
  '/mentions': '/mentions-legales',
  '/regles-du-jeu': '/regles',
};

/** Premières parties d'adresse de l'appli avant son déménagement sous /jouer/ (anciens favoris, anciennes TWA). */
const ANCIENNES_ROUTES_APPLI = ['league', 'match', 'player', 'login', 'settings', 'welcome', 'rules'];

const NAV = [
  { path: '/', label: 'Le jeu' },
  { path: '/regles', label: 'Règles' },
  { path: '/installer', label: 'Installer' },
  { path: '/faq', label: 'FAQ' },
];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function variables(): Record<string, { html: string; text: string }> {
  const depot = `https://github.com/${config.appRepo || 'LIPMO/mpg-rugby'}`;
  const aCompleter = (v: string) =>
    v ? { html: esc(v).replace(/\s*\|\s*/g, '<br />'), text: v.replace(/\s*\|\s*/g, ', ') } : { html: '<em class="a-completer">à compléter par l’hébergeur</em>', text: 'à compléter' };
  const simple = (v: string) => ({ html: esc(v), text: v });
  return {
    SITE_URL: simple(config.publicUrl),
    APP_URL: simple('/jouer/'),
    APK_URL: simple(`${depot}/releases/latest`),
    DEPOT_URL: simple(depot),
    CONTACT_EMAIL: simple(config.contactEmail),
    EDITEUR_NOM: aCompleter(config.legalNom),
    EDITEUR_ADRESSE: aCompleter(config.legalAdresse),
    HEBERGEUR: aCompleter(config.legalHebergeur),
    DATE_MAJ: simple(DATE_MAJ_LEGAL),
    VERSION: simple(process.env.BREMUS_VERSION ?? 'dev'),
    ANNEE: simple(String(new Date().getFullYear())),
  };
}

/** Remplace les {{VARIABLES}} : texte brut dans le JSON-LD, HTML ailleurs. */
function remplir(html: string): string {
  const vars = variables();
  const parVariable = (mode: 'html' | 'text', json: boolean) => (_m: string, nom: string) => {
    const v = vars[nom];
    if (!v) return _m;
    return json ? JSON.stringify(v[mode]).slice(1, -1) : v[mode];
  };
  return html
    .split(/(<script type="application\/ld\+json">[\s\S]*?<\/script>)/)
    .map((morceau) =>
      morceau.startsWith('<script type="application/ld+json">')
        ? morceau.replace(/\{\{([A-Z_]+)\}\}/g, parVariable('text', true))
        : morceau.replace(/\{\{([A-Z_]+)\}\}/g, parVariable('html', false)),
    )
    .join('');
}

interface Fragment {
  titre: string;
  description: string;
  image?: string;
  noindex: boolean;
  corps: string;
  modifie: Date;
}

const cache = new Map<string, { mtime: number; fragment: Fragment }>();

function lireFragment(slug: string): Fragment | null {
  const file = join(pagesDir, `${slug}.html`);
  if (!existsSync(file)) return null;
  const mtime = statSync(file).mtimeMs;
  const hit = cache.get(slug);
  if (hit && hit.mtime === mtime) return hit.fragment;
  const brut = readFileSync(file, 'utf8');
  const tete = brut.match(/^\s*<!--([\s\S]*?)-->/);
  const meta: Record<string, string> = {};
  for (const ligne of (tete?.[1] ?? '').split('\n')) {
    const m = ligne.match(/^\s*([a-z]+)\s*:\s*(.+?)\s*$/i);
    if (m) meta[m[1].toLowerCase()] = m[2];
  }
  const fragment: Fragment = {
    titre: meta.titre ?? 'Mon Brémus',
    description: meta.description ?? '',
    image: meta.image,
    noindex: /noindex/i.test(meta.robots ?? ''),
    corps: tete ? brut.slice(tete[0].length) : brut,
    modifie: new Date(mtime),
  };
  cache.set(slug, { mtime, fragment });
  return fragment;
}

function rendre(page: PageDef | null, f: Fragment, chemin: string): string {
  const site = config.publicUrl;
  const url = `${site}${chemin}`;
  const image = `${site}${f.image ?? '/site/img/partage.png'}`;
  const indexable = config.siteIndexable && !f.noindex;
  const titre = remplir(f.titre);
  const description = remplir(f.description);
  const fil =
    page && page.path !== '/'
      ? `<script type="application/ld+json">${JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${site}/` },
            { '@type': 'ListItem', position: 2, name: page.label, item: url },
          ],
        })}</script>`
      : '';
  const nav = NAV.map((n) => `<a href="${n.path}"${page?.path === n.path ? ' aria-current="page"' : ''}>${n.label}</a>`).join('');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}" />
<meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow'}" />
${indexable && page ? `<link rel="canonical" href="${esc(url)}" />` : ''}
<meta name="theme-color" content="#120c09" />
<meta name="color-scheme" content="dark" />
<meta name="application-name" content="Mon Brémus" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Mon Brémus" />
<meta property="og:locale" content="fr_FR" />
<meta property="og:title" content="${esc(titre)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${esc(url)}" />
<meta property="og:image" content="${esc(image)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="Mon Brémus, le rugby du Top 14 entre amis" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(titre)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(image)}" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/png" sizes="32x32" href="/site/img/favicon-32.png" />
<link rel="apple-touch-icon" href="/site/img/icone-180.png" />
<link rel="stylesheet" href="/site/style.css?v=${encodeURIComponent(process.env.BREMUS_VERSION ?? 'dev')}" />
<script src="/site/site.js" defer></script>
${fil}
</head>
<body>
<a class="lien-evitement" href="#contenu">Aller au contenu</a>
<header class="entete">
  <div class="conteneur">
    <a class="marque" href="/" aria-label="Mon Brémus, accueil"><img src="/site/img/logo-192.png" width="36" height="36" alt="" />Mon Brémus</a>
    <button class="menu-bouton" type="button" aria-expanded="false" aria-controls="menu">Menu</button>
    <nav class="nav" id="menu" aria-label="Menu principal">${nav}<a class="btn btn-primaire btn-petit" href="/jouer/">Jouer</a></nav>
  </div>
</header>
<main id="contenu">
${remplir(f.corps)}
</main>
<footer class="pied">
  <div class="conteneur">
    <div class="pied-grille">
      <div>
        <a class="marque" href="/"><img src="/site/img/logo-192.png" width="36" height="36" alt="" loading="lazy" />Mon Brémus</a>
        <p style="margin-top:12px">Le rugby du Top 14 entre amis : mercato à l’aveugle, duels chaque journée et cartes bonus. Gratuit, sans pub, sans argent.</p>
      </div>
      <div>
        <h2>Le jeu</h2>
        <ul><li><a href="/jouer/">Jouer</a></li><li><a href="https://play.google.com/store/apps/details?id=com.lipmo.bremus" rel="noopener">Google Play</a></li><li><a href="/regles">Règles</a></li><li><a href="/installer">Installer l’appli</a></li><li><a href="/faq">FAQ</a></li></ul>
      </div>
      <div>
        <h2>Le projet</h2>
        <ul><li><a href="/a-propos">À propos</a></li><li><a href="/credits-photos">Crédits photos</a></li><li>${remplir('<a href="{{DEPOT_URL}}" rel="noopener">Code source</a>')}</li><li>${remplir('<a href="mailto:{{CONTACT_EMAIL}}">Contact</a>')}</li></ul>
      </div>
      <div>
        <h2>Informations légales</h2>
        <ul><li><a href="/mentions-legales">Mentions légales</a></li><li><a href="/cgu">Conditions d’utilisation</a></li><li><a href="/confidentialite">Confidentialité</a></li><li><a href="/cookies">Cookies</a></li><li><a href="/suppression-compte">Supprimer son compte</a></li></ul>
      </div>
    </div>
    <div class="pied-bas">
      <span>© ${new Date().getFullYear()} Mon Brémus · version ${esc(process.env.BREMUS_VERSION ?? 'dev')}</span>
      <span>Jeu indépendant, sans lien avec la LNR, la FFR ni les clubs du Top 14.</span>
    </div>
  </div>
</footer>
</body>
</html>
`;
}

const ENTETES_SECURITE = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
};

function envoyerPage(reply: FastifyReply, page: PageDef | null, chemin: string, statut = 200) {
  const f = lireFragment(page?.slug ?? '404');
  if (!f) return reply.status(statut === 200 ? 500 : statut).type('text/plain; charset=utf-8').send('Page indisponible.');
  return reply
    .status(statut)
    .headers(ENTETES_SECURITE)
    .header('cache-control', statut === 200 ? 'public, max-age=300' : 'no-store')
    .type('text/html; charset=utf-8')
    .send(rendre(page, f, chemin));
}

/** Page 404 du site (utilisée par le gestionnaire « introuvable » global). */
export function page404(reply: FastifyReply) {
  return envoyerPage(reply, null, '/404', 404);
}

const KILL_SWITCH_SW = `// Ancien service worker (appli servie à la racine avant la v0.3) : il se retire tout seul.
// L'appli est maintenant sous /jouer/ avec son propre service worker.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.registration.unregister();
    for (const k of await caches.keys()) if (k === 'bremus-v1') await caches.delete(k);
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
`;

export function registerSite(app: FastifyInstance) {
  // Fichiers du site (styles, images, petit script du menu). Les fragments de pages ne sont pas servis tels quels.
  app.register(fastifyStatic, {
    root: siteDir,
    prefix: '/site/',
    decorateReply: false,
    allowedPath: (chemin) => !chemin.startsWith('/pages/') && !chemin.endsWith('.json'),
    setHeaders: (res) => res.setHeader('cache-control', 'public, max-age=86400'),
  });

  const servirFichier = (chemin: string, fichier: string, type: string) =>
    app.get(chemin, async (_req, reply) => {
      const f = join(siteDir, fichier);
      if (!existsSync(f)) return reply.status(404).send();
      return reply.header('cache-control', 'public, max-age=86400').type(type).send(readFileSync(f));
    });
  servirFichier('/favicon.ico', 'img/favicon.ico', 'image/x-icon');
  servirFichier('/apple-touch-icon.png', 'img/icone-180.png', 'image/png');
  servirFichier('/apple-touch-icon-precomposed.png', 'img/icone-180.png', 'image/png');

  app.get('/sw.js', async (_req, reply) =>
    reply.header('cache-control', 'no-store').type('text/javascript; charset=utf-8').send(KILL_SWITCH_SW),
  );

  app.get('/robots.txt', async (_req, reply) => {
    const lignes = config.siteIndexable
      ? ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /admin', '', `Sitemap: ${config.publicUrl}/sitemap.xml`]
      : ['# Instance privée : rien à indexer.', 'User-agent: *', 'Disallow: /'];
    return reply.type('text/plain; charset=utf-8').header('cache-control', 'public, max-age=3600').send(`${lignes.join('\n')}\n`);
  });

  app.get('/sitemap.xml', async (_req, reply) => {
    const pages = config.siteEnabled && config.siteIndexable ? PAGES : [];
    const urls = pages
      .map((p) => {
        const f = lireFragment(p.slug);
        if (!f || f.noindex) return '';
        return `  <url><loc>${esc(config.publicUrl + p.path)}</loc><lastmod>${f.modifie.toISOString().slice(0, 10)}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority.toFixed(1)}</priority></url>`;
      })
      .filter(Boolean)
      .join('\n');
    return reply
      .type('application/xml; charset=utf-8')
      .header('cache-control', 'public, max-age=3600')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  });

  // Pages du site.
  for (const page of PAGES) {
    app.get(page.path, async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string | undefined>;
      // Anciennes appli installées (PWA / TWA) qui démarraient sur « /?source=… ».
      if (page.path === '/' && (q.source === 'pwa' || q.source === 'twa')) return reply.redirect(`/jouer/?source=${q.source}`, 302);
      if (page.path === '/' && !config.siteEnabled) return reply.redirect('/jouer/', 302);
      return envoyerPage(reply, page, page.path);
    });
    if (page.path !== '/') app.get(`${page.path}/`, async (_req, reply) => reply.redirect(page.path, 301));
  }

  for (const [ancienne, nouvelle] of Object.entries(REDIRECTIONS)) {
    app.get(ancienne, async (_req, reply) => reply.redirect(nouvelle, 301));
  }
}

/** Ancienne adresse de l'appli (avant /jouer/) ? Renvoie la nouvelle, sinon null. */
export function ancienneAdresseAppli(chemin: string): string | null {
  const premier = chemin.split('/')[1] ?? '';
  return ANCIENNES_ROUTES_APPLI.includes(premier) ? `/jouer${chemin}` : null;
}
