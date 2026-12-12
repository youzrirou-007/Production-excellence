const CACHE_NAME = 'hydromines-production-cache-v6';

// Assets to pre-cache immediately on service worker installation
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/icons/favicon.svg',
  '/icons/favicon.ico',
  '/icons/favicon-32.png',
  '/icons/favicon-16.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon-monochrome-512.png',
];

// Install Event: Pre-cache core files and take over immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('Pre-caching failed, but Service Worker will still cache dynamically:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate Event: Clean up old caches and take control of all pages
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event: Dynamic Caching Strategies
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and external API/Firebase endpoints to avoid interference
  if (request.method !== 'GET' || 
      url.hostname.includes('firebase') || 
      url.hostname.includes('googleapis') ||
      url.pathname.startsWith('/api/') ||
      // Guide de forage 3D (iframe) : jamais intercepté — sinon sa page remplacerait l'index de l'app hors ligne
      // et ses textures resteraient figées dans le cache après une mise à jour (mêmes noms de fichiers)
      url.pathname.startsWith('/guide-forage-3d/') ||
      // Dossiers de documents partagés (ex. /hydrosmi-8-december/) : pages à part, jamais interceptées — sinon leur
      // page remplacerait l'index de l'app hors ligne et les PDF / Excel resteraient figés dans le cache
      url.pathname.startsWith('/hydrosmi-')) {
    return;
  }

  // Handle HTML navigation requests defensively for offline React Router (Bug 8 Fix)
  const isNavigate = request.mode === 'navigate' || 
                     (request.headers.get('accept') && request.headers.get('accept').includes('text/html'));
  
  if (isNavigate) {
    event.respondWith(
      fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put('/index.html', responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        return caches.match('/index.html').then((cachedIndex) => {
          return cachedIndex || caches.match('/');
        });
      })
    );
    return;
  }

  // Caching Strategy: Cache-First for assets, images, icons, and CSS/JS chunks
  const isStaticAsset = 
    url.pathname.includes('/assets/') ||
    url.pathname.match(/\.(png|jpg|jpeg|gif|svg|ico|webp|avif|woff|woff2|css|js)$/i);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          // Serve from cache instantly (0KB network request)
          return cachedResponse;
        }

        // Fetch from network, cache it, then return
        return fetch(request).then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200) {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
          return networkResponse;
        }).catch(() => {
          // Fallback if offline
          return new Response('Offline Asset Not Found', { status: 404, statusText: 'Offline' });
        });
      })
    );
  } else {
    // Network-First strategy with Cache Fallback for HTML/routing
    event.respondWith(
      fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        // Fallback to cache if network fails (e.g. offline)
        return caches.match(request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          // If the page/route itself is not cached, return the root cached index.html
          return caches.match('/index.html').then((cachedIndex) => {
            return cachedIndex || caches.match('/');
          });
        });
      })
    );
  }
});

// Réception du signal SKIP_WAITING depuis l'app → active immédiatement le nouveau SW
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
