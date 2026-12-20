'use strict';
// Network first, so a new version shows at once; the saved copy serves when offline.
const CACHE = 'project-one';
const FILES = ['/', '/style.css', '/languages.js', '/app.js', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));

self.addEventListener('fetch', (e) => {
  const { pathname, origin } = new URL(e.request.url);
  if (e.request.method !== 'GET' || origin !== location.origin || !FILES.includes(pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(pathname, copy)));
    }
    return res;
  }).catch(() => caches.match(pathname)));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(([open]) => (open ? open.focus() : self.clients.openWindow('/'))));
});
