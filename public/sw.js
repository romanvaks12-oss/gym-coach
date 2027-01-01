/* Offline shell.
   Навигация — network-first: свежий index.html, чтобы обновления были видны сразу.
   Офлайн — отдаём кэш. Остальные GET — stale-while-revalidate.
   Данные живут в IndexedDB, кэш их не теряет. */
const CACHE = "gym-coach-v6";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch("./", { cache: "reload" });
    if (!page.ok) throw new Error("Cannot cache app shell");
    const html = await page.clone().text();
    const assets = Array.from(html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g), match => match[1]);
    await cache.addAll(["./manifest.webmanifest", ...assets]);
    await cache.put("./", page);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("gym-coach-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("./", copy));
          }
          return res;
        })
        .catch(() => caches.match("./")),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached || caches.match("./"));
      return cached || network;
    }),
  );
});
