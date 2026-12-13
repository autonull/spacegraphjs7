/**
 * The shell's cache: network-first, so a dev server edit is never served
 * stale, with the last good response kept per URL. `/pty` is transport and
 * never cached. A successful first load leaves the whole module graph in
 * the cache, so an offline reload boots the saved wall.
 */

const CACHE = 'zt-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const cacheable = (request) => {
    if (request.method !== 'GET') return false;
    const url = new URL(request.url);
    return url.origin === location.origin && !url.pathname.startsWith('/pty');
};

self.addEventListener('fetch', (event) => {
    if (!cacheable(event.request)) return;
    event.respondWith(
        fetch(event.request)
            .then(async (response) => {
                if (response.ok) {
                    const copy = response.clone();
                    await caches.open(CACHE).then((cache) => cache.put(event.request, copy));
                }
                return response;
            })
            .catch(async () => (await caches.match(event.request)) ?? Response.error()),
    );
});
