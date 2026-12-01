// =========================================================================
// SPECIMENRY — sw.js
// Offline app shell. Lets the installed app open with no signal (field use).
// Specimen data is NOT handled here — it lives in IndexedDB (see db.js).
// Bump CACHE_VERSION on release so old shells are cleaned up.
// =========================================================================
var CACHE_VERSION = 'v0.9.25';
var SHELL_CACHE = 'specimenry-shell-' + CACHE_VERSION;
var CDN_CACHE = 'specimenry-cdn-' + CACHE_VERSION;

var SHELL_FILES = [
    './',
    'index.html',
    'manifest.webmanifest',
    'css/style.css',
    'css/mobile-app-shell.css',
    'js/heic-to.js',
    'js/map-data.js',
    'js/app.js',
    'js/lib/errors.js',
    'js/lib/db.js',
    'js/lib/changelog.js',
    'js/lib/mineral-care.js',
    'js/lib/provenance.js',
    'js/lib/filters.js',
    'js/lib/dictation-status.js',
    'js/lib/trips.js',
    'js/lib/localities.js',
    'js/lib/groups.js',
    'js/lib/share-catalog.js',
    'js/lib/share-card.js',
    'js/lib/export-zip.js',
    'js/lib/qr.js',
    'js/lib/backup.js',
    'js/lib/duplicates.js',
    'js/lib/timemap.js',
    'img/favicon.png',
    'img/logo.png',
    'img/logo_flat.png',
    'img/logo_flat_light.png'
];

// Version-pinned library hosts: safe to serve cache-first.
var CDN_HOSTS = [
    'cdn.jsdelivr.net',
    'unpkg.com',
    'cdnjs.cloudflare.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com'
];

// Slow field connections: fall back to cache instead of hanging.
var NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(SHELL_CACHE).then(function(cache) {
            return cache.addAll(SHELL_FILES);
        }).then(function() {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(keys) {
            return Promise.all(keys.map(function(key) {
                if (key.indexOf('specimenry-') === 0 && key !== SHELL_CACHE && key !== CDN_CACHE) {
                    return caches.delete(key);
                }
            }));
        }).then(function() {
            return self.clients.claim();
        })
    );
});

function networkWithTimeout(request) {
    return new Promise(function(resolve, reject) {
        var timer = setTimeout(function() { reject(new Error('timeout')); }, NETWORK_TIMEOUT_MS);
        fetch(request).then(function(res) {
            clearTimeout(timer);
            resolve(res);
        }, function(err) {
            clearTimeout(timer);
            reject(err);
        });
    });
}

// Same-origin: network-first so online users always get the latest build.
// Only the page itself falls back to cache on a slow network. Scripts and
// styles wait for the network (cache only when offline), so a fresh page is
// never paired with a stale app.js — that left new buttons without handlers.
function handleSameOrigin(event) {
    var request = event.request;
    var isNavigation = request.mode === 'navigate';
    var fetchPromise = isNavigation ? networkWithTimeout(request) : fetch(request);
    return fetchPromise.then(function(res) {
        if (res && res.ok) {
            var copy = res.clone();
            // Store assets under their plain path (index.html adds ?v=<version>)
            var key = isNavigation ? 'index.html' : request.url.split('?')[0];
            event.waitUntil(caches.open(SHELL_CACHE).then(function(cache) {
                return cache.put(key, copy);
            }));
        }
        return res;
    }).catch(function() {
        // Navigations (incl. ?connect= / #catalog= deep links) all map to the shell
        var lookup = isNavigation ? 'index.html' : request;
        return caches.match(lookup, { ignoreSearch: true }).then(function(hit) {
            if (hit) return hit;
            return Response.error();
        });
    });
}

// Pinned CDN libraries: cache-first. Opaque responses are only kept for
// scripts/styles — Chrome pads each opaque entry (~7 MB) against the origin
// quota, which is shared with the IndexedDB specimen vault.
function handleCdn(event) {
    var request = event.request;
    return caches.match(request).then(function(hit) {
        if (hit) return hit;
        return fetch(request).then(function(res) {
            var cacheable = res && (res.ok ||
                (res.type === 'opaque' && (request.destination === 'script' || request.destination === 'style')));
            if (cacheable) {
                var copy = res.clone();
                event.waitUntil(caches.open(CDN_CACHE).then(function(cache) {
                    return cache.put(request, copy);
                }));
            }
            return res;
        });
    });
}

self.addEventListener('fetch', function(event) {
    var request = event.request;
    if (request.method !== 'GET') return;

    var url = new URL(request.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    if (url.origin === self.location.origin) {
        // Optional first-run seed file — never cache a stale copy of it
        if (url.pathname.slice(-12) === 'fossils.json') return;
        event.respondWith(handleSameOrigin(event));
        return;
    }

    if (CDN_HOSTS.indexOf(url.hostname) !== -1) {
        event.respondWith(handleCdn(event));
    }
    // Everything else (Drive, Wikipedia, PBDB, maps, analytics, sync) goes straight to the network.
});
