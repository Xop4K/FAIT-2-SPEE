const APP_CACHE_NAME = 'fait2spee-app-v2';
const PRESERVED_CACHES = new Set([APP_CACHE_NAME, 'fait2spee-media-v1']);

const CORE_ASSETS = [
  './',
  './index.html',
  './assets/aistudio/LogoV2_1bce4084.png',
];

function isCatalogueMediaPath(pathname) {
  return pathname.includes('/assets/catalogue/');
}

function isMediaFilePath(pathname) {
  return /\.(jpe?g|gif|png|webp|svg)$/i.test(pathname);
}

function isHtmlResponse(response) {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  return contentType.includes('text/html') || contentType.includes('application/xhtml');
}

function isImageResponse(response) {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  return contentType.startsWith('image/');
}

function isValidResponseToCache(requestUrl, response) {
  if (!response || !response.ok || response.type !== 'basic') return false;
  if (isCatalogueMediaPath(requestUrl.pathname)) {
    return isImageResponse(response) && !isHtmlResponse(response);
  }
  if (isMediaFilePath(requestUrl.pathname) && isHtmlResponse(response)) {
    return false;
  }
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('fait2spee-') && !PRESERVED_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(APP_CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(APP_CACHE_NAME);
          return (
            (await cache.match(request)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./'))
          );
        }),
    );
    return;
  }

  // Same-origin catalogue & icon images: never serve or cache HTML SPA fallback as media
  if (isCatalogueMediaPath(url.pathname) || isMediaFilePath(url.pathname)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached && isValidResponseToCache(url, cached)) {
          return cached;
        }
        try {
          const response = await fetch(request);
          if (isCatalogueMediaPath(url.pathname) && !isImageResponse(response)) {
            return new Response(null, { status: 404, statusText: 'Catalogue media unavailable' });
          }
          if (isValidResponseToCache(url, response)) {
            const copy = response.clone();
            caches.open(APP_CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        } catch {
          return cached && isValidResponseToCache(url, cached)
            ? cached
            : new Response(null, { status: 504, statusText: 'Media offline' });
        }
      }),
    );
    return;
  }

  // Scripts / CSS / JSON / app shell: Network-First so stale code is never trapped behind Cache-First
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (isValidResponseToCache(url, response)) {
          const copy = response.clone();
          caches.open(APP_CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(APP_CACHE_NAME);
        return (await cache.match(request)) || Response.error();
      }),
  );
});
