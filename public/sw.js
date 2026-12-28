// Offline play: hashed assets come from the cache, pages from the network when there is one.
const CACHE = 'dungeon-v3';

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(['./', './icon.svg', './manifest.webmanifest'])));
});

self.addEventListener('activate', event => {
    // Other apps on the same origin have their own caches; only clear this game's old ones.
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(key => key.startsWith('dungeon-') && key !== CACHE).map(key => caches.delete(key))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    const { request } = event;
    // Monster data has its own offline fallback in the game.
    if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
    const store = response => {
        if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
        }
        return response;
    };
    event.respondWith(request.url.includes('/assets/')
        ? caches.match(request).then(hit => hit ?? fetch(request).then(store))
        : fetch(request).then(store).catch(() => caches.match(request).then(hit => hit ?? caches.match('./'))));
});
