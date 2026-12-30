const paths = new Set(BOOKING_ASSETS);
const routes = new Set(["/staff", "/booking", "/owner"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(BOOKING_CACHE);
      await cache.addAll(
        BOOKING_ASSETS.map((path) => new Request(path, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) => key.startsWith("eagle-booking-") && key !== BOOKING_CACHE,
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (
    request.mode === "navigate" &&
    routes.has(url.pathname.replace(/\/$/, ""))
  ) {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/", { cacheName: BOOKING_CACHE }),
      ),
    );
  } else if (paths.has(url.pathname)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(url.pathname, {
          cacheName: BOOKING_CACHE,
        });
        return cached || fetch(request);
      })(),
    );
  }
});
