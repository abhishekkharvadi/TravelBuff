const CACHE_NAME = 'travelbuff-v8.3.1-1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/fonts/inter-var-latin.woff2',
  '/fonts/outfit-var-latin.woff2'
];

// Guard against ever caching Vite dev-server HTML documents (prevents dev/prod cache poisoning on :3000)
function isViteDevHtml(htmlText) {
  return typeof htmlText === 'string' && (
    htmlText.includes('/@vite/client') ||
    htmlText.includes('/@react-refresh') ||
    htmlText.includes('/src/main.jsx')
  );
}

// Extract hashed Vite asset URLs referenced in index.html
function extractAssetsFromHtml(htmlText) {
  const assetRegex = /(?:src|href)=["'](\/assets\/[^"']+)["']/g;
  let match;
  const assetUrls = [];
  while ((match = assetRegex.exec(htmlText)) !== null) {
    assetUrls.push(match[1]);
  }
  return Array.from(new Set(assetUrls)).sort();
}

// Helper to extract and cache Vite assets from index.html
async function cacheAssetsFromHtml(cache, htmlText) {
  const assetUrls = extractAssetsFromHtml(htmlText);
  await Promise.allSettled(
    assetUrls.map(async (assetUrl) => {
      try {
        const existing = await cache.match(assetUrl);
        if (existing) return;
        const res = await fetch(assetUrl);
        if (res && res.status === 200) {
          await cache.put(assetUrl, res);
        }
      } catch (err) {
        console.warn('[Service Worker] Asset pre-cache skip for:', assetUrl);
      }
    })
  );
}

// Helper to pre-cache critical entry + HomePage + offline TripMode lazy chunks from build manifest
async function cacheAssetsFromPrecacheManifest(cache) {
  try {
    const manifestRes = await fetch('/precache-manifest.json', { cache: 'no-store' });
    if (!manifestRes || manifestRes.status !== 200) return;
    const contentType = String(manifestRes.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) return;
    const manifest = await manifestRes.json();
    const assetUrls = Array.isArray(manifest?.assets) ? manifest.assets : [];
    await Promise.allSettled(
      assetUrls.map(async (assetUrl) => {
        try {
          const existing = await cache.match(assetUrl);
          if (existing) return;
          const res = await fetch(assetUrl);
          if (res && res.status === 200) {
            await cache.put(assetUrl, res);
          }
        } catch (err) {
          console.warn('[Service Worker] Precache manifest skip for:', assetUrl);
        }
      })
    );
  } catch (err) {
    console.warn('[Service Worker] Precache manifest unavailable (dev or offline):', err?.message || err);
  }
}

// Notify controlled window clients when a newer app shell bundle is ready
async function notifyClientsUpdateReady() {
  try {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      client.postMessage({ type: 'TB_APP_UPDATE_READY' });
    }
  } catch (_) {}
}

// Background revalidation for Option 2A Instant Cache-First HTML Shell
async function revalidateHtmlShell(cachedHtmlResponse) {
  try {
    const networkResponse = await fetch('/index.html', { cache: 'no-store' });
    if (!networkResponse || networkResponse.status !== 200) return;

    const freshCloneForText = networkResponse.clone();
    const freshText = await freshCloneForText.text();
    if (isViteDevHtml(freshText)) return;

    const freshSig = extractAssetsFromHtml(freshText).join('|');

    let prevSig = '';
    if (cachedHtmlResponse) {
      try {
        const prevText = await cachedHtmlResponse.text();
        prevSig = extractAssetsFromHtml(prevText).join('|');
      } catch (_) {}
    }

    const cache = await caches.open(CACHE_NAME);
    await cache.put('/index.html', networkResponse.clone());
    await cache.put('/', networkResponse.clone());
    await cacheAssetsFromHtml(cache, freshText);
    await cacheAssetsFromPrecacheManifest(cache);

    if (freshSig && prevSig !== freshSig) {
      await notifyClientsUpdateReady();
    }
  } catch (_) {
    // Offline or unreachable server — silent no-op; cached shell already served cleanly
  }
}

// Install Event - Pre-cache core app shell, self-hosted fonts & bundled JS/CSS
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        console.log('[Service Worker] Pre-caching core app shell & self-hosted fonts');
        let indexHtmlText = '';
        await Promise.allSettled(
          ASSETS_TO_CACHE.map(async (url) => {
            try {
              const res = await fetch(url, { cache: 'no-store' });
              if (res && res.status === 200) {
                if (url === '/index.html' || url === '/') {
                  const cloned = res.clone();
                  const text = await cloned.text();
                  if (isViteDevHtml(text)) return;
                  indexHtmlText = text;
                }
                await cache.put(url, res);
              }
            } catch (err) {
              console.warn('[Service Worker] Non-blocking pre-cache skip for:', url);
            }
          })
        );
        if (indexHtmlText) {
          await cacheAssetsFromHtml(cache, indexHtmlText);
        }
        await cacheAssetsFromPrecacheManifest(cache);
      })
      .then(() => self.skipWaiting())
  );
});

// Activate Event - Clean up old cache versions safely
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Clearing old cache', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event
self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);

  // Exclude API requests, uploads, WebSockets, precache manifest, dev tooling/modules, and non-GET methods
  if (
    requestUrl.pathname.startsWith('/api') ||
    requestUrl.pathname.startsWith('/uploads') ||
    requestUrl.pathname.startsWith('/src/') ||
    requestUrl.pathname.startsWith('/@') ||
    requestUrl.pathname === '/precache-manifest.json' ||
    requestUrl.pathname.includes('/node_modules/') ||
    requestUrl.search.includes('v=') ||
    requestUrl.search.includes('t=') ||
    requestUrl.protocol === 'ws:' ||
    requestUrl.protocol === 'wss:' ||
    event.request.method !== 'GET'
  ) {
    return; // Let browser handle natively
  }

  // Option 2A: Instant Cache-First HTML Shell (<5ms) + Background Update Check
  if (event.request.mode === 'navigate' || requestUrl.pathname === '/' || requestUrl.pathname === '/index.html') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        let cached = (await cache.match('/index.html')) || (await cache.match('/'));
        if (cached) {
          try {
            const cachedText = await cached.clone().text();
            if (isViteDevHtml(cachedText)) {
              await cache.delete('/index.html');
              await cache.delete('/');
              cached = null;
            }
          } catch (_) {}
        }
        if (cached) {
          event.waitUntil(revalidateHtmlShell(cached.clone()));
          return cached;
        }

        // First-ever launch before cache is warm: fetch from network and populate cache
        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && networkResponse.status === 200) {
            const cloneForIndex = networkResponse.clone();
            const cloneForRoot = networkResponse.clone();
            const cloneForText = networkResponse.clone();
            event.waitUntil(
              (async () => {
                try {
                  const text = await cloneForText.text();
                  if (isViteDevHtml(text)) return;
                  await cache.put('/index.html', cloneForIndex);
                  await cache.put('/', cloneForRoot);
                  await cacheAssetsFromHtml(cache, text);
                  await cacheAssetsFromPrecacheManifest(cache);
                } catch (_) {}
              })()
            );
          }
          return networkResponse;
        } catch (_) {
          return (await caches.match('/index.html')) || (await caches.match('/'));
        }
      })()
    );
    return;
  }

  // Cache-First strategy with dual query & clean-path matching for offline reliability
  event.respondWith(
    (async () => {
      const cleanUrl = requestUrl.origin + requestUrl.pathname;

      // 1. Check exact request in cache
      let cached = await caches.match(event.request);
      if (cached) return cached;

      // 2. Check clean path without query parameters
      if (requestUrl.search) {
        cached = await caches.match(cleanUrl);
        if (cached) return cached;
      }

      // 3. Fallback check with ignoreSearch across all open caches
      cached = await caches.match(event.request, { ignoreSearch: true });
      if (cached) return cached;

      cached = await caches.match(cleanUrl, { ignoreSearch: true });
      if (cached) return cached;

      // 4. Not in cache: Attempt network fetch and dynamically store in cache
      try {
        const networkResponse = await fetch(event.request);
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          (networkResponse.type === 'basic' || networkResponse.type === 'cors' || networkResponse.type === 'opaque')
        ) {
          const responseToCache = networkResponse.clone();
          const cleanResponseToCache = requestUrl.search ? networkResponse.clone() : null;
          const cache = await caches.open(CACHE_NAME);
          await cache.put(event.request, responseToCache);
          if (cleanResponseToCache) {
            try {
              await cache.put(cleanUrl, cleanResponseToCache);
            } catch (_) {
              // Ignore opaque put errors on synthetic paths
            }
          }
        }
        return networkResponse;
      } catch (err) {
        try {
          const anyCacheMatch = await caches.match(event.request, { ignoreSearch: true });
          if (anyCacheMatch) return anyCacheMatch;
        } catch (_) {}
        console.warn('[Service Worker] Offline resource not found:', event.request.url);
        return new Response('', {
          status: 404,
          statusText: 'Offline Resource Unavailable',
          headers: new Headers({ 'Content-Type': 'text/plain' })
        });
      }
    })()
  );
});
