// Service worker de Mon Brémus : rend l'appli web installable et affiche une page
// « Pas de réseau » au lieu de l'écran d'erreur du navigateur.
// Les données du jeu (/api) ne sont JAMAIS mises en cache : elles viennent toujours du serveur.
const CACHE = 'bremus-jouer-v1';
const BASE = '/jouer';
const PRECACHE = [`${BASE}/offline.html`, `${BASE}/icons/icon-192.png`];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bremus-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function store(req, res) {
  const cache = await caches.open(CACHE);
  // Nouvelle version de l'appli : les fichiers de la précédente ne serviront plus.
  if (/\/entry-[0-9a-f]+\.js$/.test(req.url)) {
    const old = (await cache.keys()).filter((k) => /\/(_expo|assets)\//.test(k.url));
    await Promise.all(old.map((k) => cache.delete(k)));
  }
  await cache.put(req, res);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(`${BASE}/`)) return;

  // Pages : toujours la version en ligne (mises à jour immédiates), page hors ligne en secours.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(`${BASE}/offline.html`)));
    return;
  }
  // Fichiers de l'appli (/jouer/_expo/…, /jouer/assets/…) : leur nom change à chaque version → cache sans risque.
  if (['/_expo/', '/assets/', '/icons/'].some((p) => url.pathname.startsWith(BASE + p))) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) event.waitUntil(store(req, res.clone()));
            return res;
          }),
      ),
    );
  }
});
