/* Service worker de SEUIL, généré au build par scripts/build-sw.mjs : ne pas modifier out/sw.js à la main.
 *
 * - Installation : toute l'application (pages, scripts, styles, polices, moteur SQLite) est mise en cache.
 * - Ensuite, tout est servi depuis ce cache : l'application fonctionne entièrement hors ligne.
 * - Une nouvelle version s'installe en arrière-plan et attend : l'interface propose de l'activer,
 *   jamais au milieu d'un geste. Les données restent dans la base locale (OPFS), hors de ce cache.
 * - Aucune requête vers un autre domaine n'est interceptée ni émise.
 */
const VERSION = '__SEUIL_VERSION__';
const PRECACHE = __SEUIL_PRECACHE__;
const CACHE = `seuil-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('seuil-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});

/** Pages : « /failles » et « /failles/ » désignent la même page exportée. */
function pageKey(url) {
  const path = url.pathname;
  if (path.endsWith('/')) return path;
  if (path.endsWith('/index.html')) return path.slice(0, -'index.html'.length);
  return /\.[a-z0-9]+$/i.test(path.split('/').pop() || '') ? path : `${path}/`;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(pageKey(url), { ignoreSearch: true });
        if (hit) return hit;
        try {
          return await fetch(request);
        } catch {
          return (await cache.match('/404.html')) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Les données de navigation de Next portent un paramètre (?_rsc=…) : le contenu est le même.
      const hit = await cache.match(request, { ignoreSearch: true });
      if (!hit) return fetch(request);
      // Réponse recopiée, sans adresse propre : un worker garde alors l'adresse demandée, paramètres et
      // fragment compris (le Web Worker de la base lit sa configuration de démarrage dans #params=…).
      const keepAddress = request.destination === 'worker' || request.destination === 'sharedworker' || url.search !== '';
      return keepAddress ? new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: hit.headers }) : hit;
    })(),
  );
});
