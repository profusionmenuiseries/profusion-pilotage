// Service worker LMS PILOTAGE : mise en cache de l'interface + notifications push.
const CACHE = 'lms-v7';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/favicon.png']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // jamais les données Supabase
  // Fichiers de l'application à nom unique (/assets/…-hash.js) : jamais modifiés, servis depuis le cache (démarrage sans réseau)
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((n) => { if (n.ok) { const copy = n.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return n; })));
    return;
  }
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});
self.addEventListener('push', (e) => {
  let d = { titre: self.location.hostname.includes('profusion') ? 'ProFusion Pilotage' : 'LMS Pilotage', message: '', lien: '/notifications' };
  try { d = { ...d, ...e.data.json() }; } catch { /* message texte */ }
  e.waitUntil(self.registration.showNotification(d.titre, { body: d.message, icon: '/icon-192.png', badge: '/favicon.png', data: { lien: d.lien }, lang: 'fr' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const lien = e.notification.data?.lien || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.location.origin));
    if (c) { c.focus(); return c.navigate(lien); }
    return self.clients.openWindow(lien);
  }));
});
