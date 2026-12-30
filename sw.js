// Garde l'application sur l'appareil pour l'ouvrir sans réseau. Les données, elles, sont dans IndexedDB.
const VERSION = 'e6e5373568b0';
const FICHIERS = ["./","garamond-italique.woff2","garamond-licence.txt","garamond.woff2","icone-180.png","icone-192.png","icone-512.png","js/app.js","js/carte.js","js/config.js","js/dessins.js","js/dom.js","js/images.js","js/logique.js","js/stock.js","js/sync.js","js/vignette.js","js/zip.js","manifest.webmanifest","style.css"];
const CACHE = 'jardin-' + VERSION;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => /* Courses et Tâches partagent la même adresse GitHub : leurs caches restent intacts. */ n.startsWith('jardin-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'installer') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(registration.scope)) return;
  const cle = e.request.mode === 'navigate' ? './' : u.pathname;
  e.respondWith(caches.open(CACHE).then((c) => c.match(cle)).then((r) => r ?? fetch(e.request)));
});
