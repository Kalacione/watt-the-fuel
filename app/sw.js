// sw.js — hors ligne : réseau d'abord, cache en secours. Les API externes ne passent pas ici
// (leurs réponses sont gardées en localStorage par carburants.js).
const CACHE = 'rop-v16';
const COQUILLE = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'logo.svg', 'icon-192.png',
  'js/app.js', 'js/calcul.js', 'js/reglages.js', 'js/geo.js', 'js/carburants.js', 'js/bornes.js', 'js/verdict.js', 'js/carte.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'data/tarifs-domicile.json', 'data/bornes.json'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((rep) => {
    if (rep.ok) { const copie = rep.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
    return rep;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
