// Local model folder support for the service worker. Loaded with importScripts() at the top of sw.js.
// Requests for Hugging Face model files are answered from a local folder (default ./models/<owner>/<repo>/<file>) when that
// folder holds the model, so nothing is downloaded. Everything else falls through to the normal handlers in sw.js.
const LM_CACHE = "local-models-config";
const LM_KEY = "https://doclab.invalid/local-models-config.json";
const LM_HF = /^https:\/\/(?:huggingface\.co|hf\.co)\/([^/?#]+)\/([^/?#]+)\/resolve\/([^/?#]+)\/([^?#]+)/;

let lmCfg = { enabled: true, base: "" };
try { lmCfg.base = new URL("models/", self.registration.scope).href; } catch {}
const lmReady = (async () => {
  try {
    const r = await (await caches.open(LM_CACHE)).match(LM_KEY);
    if (r) lmCfg = { ...lmCfg, ...(await r.json()) };
  } catch {}
})();
const lmRepos = new Map();   // "owner/repo" -> { p: Promise<boolean>, t, ok }

// A repo counts as local when <base>/<owner>/<repo>/config.json exists and is real JSON (not a server's HTML fallback page).
function lmHas(repo) {
  const hit = lmRepos.get(repo);
  if (hit && (hit.ok || Date.now() - hit.t < 20000)) return hit.p;
  const entry = { t: Date.now(), ok: false, p: null };
  entry.p = (async () => {
    try {
      const r = await fetch(new URL(`${repo}/config.json`, lmCfg.base), { cache: "no-store" });
      if (!r.ok) return false;
      const t = await r.text();
      if (/^\s*</.test(t)) return false;
      JSON.parse(t);
      entry.ok = true;
      return true;
    } catch { return false; }
  })();
  lmRepos.set(repo, entry);
  return entry.p;
}

async function lmServe(req, m) {
  await lmReady;
  if (!lmCfg.enabled || !lmCfg.base) return fetch(req);
  const repo = `${m[1]}/${m[2]}`;
  if (!(await lmHas(repo))) return fetch(req);
  try {
    const r = await fetch(new URL(`${repo}/${m[4]}`, lmCfg.base), { method: req.method, cache: "no-cache" });
    const html = /text\/html/i.test(r.headers.get("content-type") || "") && !/\.html?$/i.test(m[4]);
    if (r.ok && !html) return r;
  } catch {}
  // a local model is complete or fails clearly; it never silently falls back to downloading
  return new Response("Not in the local models folder", { status: 404, statusText: "Not Found" });
}

self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const m = LM_HF.exec(request.url);
  if (m) { e.respondWith(lmServe(request, m)); return; }
  if (lmCfg.base && request.url.startsWith(lmCfg.base)) e.respondWith(fetch(request, { cache: "no-store" }));   // never cache the models folder
});

self.addEventListener("message", e => {
  const d = e.data;
  if (d?.type === "doclab-local-config") {
    lmCfg = { enabled: d.enabled !== false, base: String(d.base || lmCfg.base) };
    lmRepos.clear();
    const save = caches.open(LM_CACHE)
      .then(c => c.put(LM_KEY, new Response(JSON.stringify(lmCfg), { headers: { "content-type": "application/json" } })))
      .catch(() => {});
    e.waitUntil?.(save);
  } else if (d?.type === "doclab-local-rescan") lmRepos.clear();
});
