const CACHE_NAME = "portfolio-dashboard-v6";
const ASSETS = [
  "/app/",
  "/app/demo",
  "/app/index.html",
  "/app/demo.html",
  "/app/styles.css",
  "/app/detail-panel.js",
  "/app/app.js",
  "/app/demo.js",
  "/app/pwa.js",
  "/app/manifest.webmanifest",
  "/app/icon.svg"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || event.request.method !== "GET") return;

  if (url.pathname.startsWith("/dashboard/") || url.pathname.startsWith("/market/")) {
    event.respondWith(fetch(event.request).catch(() => caches.match("/app/")));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request);
    })
  );
});
