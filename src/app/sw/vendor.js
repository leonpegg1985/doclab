// Library caching for the service worker. Loaded with importScripts() at the top of sw.js.
// Third-party code (marked, DOMPurify, the model runtime and its WebAssembly files) is looked up in this order:
//   1. the browser cache "vendor-cache" (filled on first use, survives app updates, works offline)
//   2. the project's ./vendor/<host>/<path> folder, if you keep a copy there
//   3. the CDN (the response is then stored in vendor-cache, so the CDN is only ever contacted once per file)
const LV_CACHE = "vendor-cache";
const LV_HOST = /^https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|cdnjs\.cloudflare\.com)\//;
const LV_MIME = { js: "text/javascript", mjs: "text/javascript", wasm: "application/wasm", json: "application/json", css: "text/css", map: "application/json", txt: "text/plain", html: "text/html" };

const lvType = path => LV_MIME[(path.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()] || "application/octet-stream";
const lvIsHtml = r => /text\/html/i.test(r.headers.get("content-type") || "");

async function lvServe(req) {
  const url = req.url.split("#")[0], u = new URL(url);
  const cache = await caches.open(LV_CACHE);
  const hit = await cache.match(url);
  if (hit) return hit;
  try {   // a copy in the project's vendor folder
    const local = new URL(`vendor/${u.host}${u.pathname}`, self.registration.scope).href;
    const r = await fetch(local, { cache: "no-cache" });
    if (r.ok && !(lvIsHtml(r) && !/\.html?$/i.test(u.pathname))) {
      const res = new Response(r.body, { status: 200, headers: { "content-type": lvType(u.pathname), "x-doclab-source": "vendor" } });
      await cache.put(url, res.clone());
      return res;
    }
  } catch {}
  const r = await fetch(req);
  if (r.ok) cache.put(url, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  if (LV_HOST.test(r.url)) { e.respondWith(lvServe(r)); return; }
  // the vendor folder itself is never cached by the app worker (the library cache above holds the copies)
  if (r.url.startsWith(new URL("vendor/", self.registration.scope).href)) e.respondWith(fetch(r, { cache: "no-store" }));
});
