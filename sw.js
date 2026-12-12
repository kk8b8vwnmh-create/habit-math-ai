const CACHE_NAME = 'habit-math-ai-v1';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './assets/icon.svg',
  './js/app.js',
  './js/storage.js',
  './js/services/faceDetector.js',
  './js/services/mathEngine.js',
  './js/services/geminiService.js',
  './js/views/dashboard.js',
  './js/views/faceStretch.js',
  './js/views/mathTutor.js',
  './js/views/settings.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        APP_SHELL_ASSETS.map((assetPath) => cache.add(assetPath))
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Gemini API や外部CDN（Tailwind / KaTeX / MediaPipe等）には一切介入せず素通し
  if (url.origin !== self.location.origin) {
    return;
  }

  // 同一オリジン静的アセットは Network-First（オフライン時のみキャッシュへフォールバック）
  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(event.request);
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          cache.put(event.request, networkResponse.clone()).catch(() => {});
        }
        return networkResponse;
      } catch {
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }

        if (event.request.mode === 'navigate') {
          const fallbackHtml =
            (await caches.match('./index.html')) || (await caches.match('./'));
          if (fallbackHtml) {
            return fallbackHtml;
          }
        }

        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});