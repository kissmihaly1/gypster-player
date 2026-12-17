const cacheName = 'gypster-pages-shell-3';
const shell = ['./', './index.html', './style.css?v=3', './app.js?v=3', './core.js', './library.js', './pack.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './wheel.png', './silence.wav', './vendor/jsQR.js'];
const urls = new Set(shell.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('gypster-pages-shell-') && key !== cacheName).map(key => caches.delete(key)))),
  ]));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./')));
  } else if (urls.has(request.url)) {
    event.respondWith(caches.match(request).then(response => response || fetch(request)));
  }
});
