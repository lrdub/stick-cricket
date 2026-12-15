// Offline support: cache the game files, serve from cache, refresh in the background.
const CACHE = 'stick-cricket-v21';
const FILES = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'voice/george/index.json'];
// Commentary voice clips (~5 MB) are cached in the background after install, so the first load stays quick.
const cacheClips = () => caches.open(CACHE).then(c => c.match('voice/george/index.json').then(r => r && r.json()).then(j => {
  if (!j) return;
  const ids = [...new Set(Object.values(j.clips))];
  return Promise.allSettled(ids.map(id => c.match('voice/george/' + id + '.mp3').then(hit => hit || c.add('voice/george/' + id + '.mp3'))));
}));
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => { cacheClips(); })));
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(hit => {
  const net = fetch(e.request).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(e.request, r.clone())); return r; }).catch(() => hit);
  return hit || net;
})));
