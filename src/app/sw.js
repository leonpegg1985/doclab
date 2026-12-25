importScripts("./sw/vendor.js");   // library cache (keep above the other importScripts lines)
importScripts("./sw/models.js");   // local model folder support (must come first)
const VERSION = "doclab-v28";
// The build fills in the hashed files of the bundle (scripts/vite-service-worker.js). In development this short list is all there is.
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
];

self.addEventListener("install", e => {
  // bypass the HTTP cache so the shell is never a mix of old and new files
  e.waitUntil(
    caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: "reload" })))))
  );
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(ks =>
      Promise.all(ks.filter(k => k !== VERSION && k.startsWith("doclab")).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // files of installed extensions live in Cache Storage and are served from there
  if (u.origin === location.origin && u.pathname.startsWith(new URL("./ext/", self.registration.scope).pathname)) {
    e.respondWith(
      caches.open("ext-files").then(c => c.match(e.request.url))
        .then(r => r || new Response("Extension file not found", { status: 404 }))
    );
    return;
  }
  const same = u.origin === location.origin;
  if (!(same || u.hostname === "cdn.jsdelivr.net")) return;

  e.respondWith(caches.open(VERSION).then(async c => {
    if (same) {
      // Serve the cached copy if the network is slow (>1.5 s) so a bad connection can't stall startup;
      // the network response still refreshes the cache for next time.
      const cached = await c.match(e.request);
      const net = fetch(e.request, { cache: "no-cache" }).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; });
      e.waitUntil(net.catch(() => {}));
      if (!cached) {
        try { return await net; }
        catch { return (e.request.mode === "navigate" ? await c.match("./index.html") : null) || Response.error(); }
      }
      return Promise.race([net.catch(() => cached), new Promise(r => setTimeout(() => r(cached), 1500))]);
    }

    // cache-first for versioned CDN libraries and wasm
    const hit = await c.match(e.request);
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok || res.type === "opaque") c.put(e.request, res.clone());
      return res;
    } catch { return Response.error(); }
  }));
});
