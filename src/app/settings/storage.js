// Helpers for the storage & cache settings panel (pure, no DOM).
export const fmtBytes = b => {
  if (!Number.isFinite(b) || b < 0) return "–";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (i === 0 ? b.toFixed(0) : b >= 100 ? b.toFixed(0) : b.toFixed(1)) + " " + u[i];
};

// localStorage keys that are preferences (not data). "Reset preferences" removes these.
export const SETTINGS_KEYS = ["device", "dtype", "sel", "models", "showThink", "budget", "treeOpen", "propsOpen", "relOpen",
  "kgSearch", "kgChat", "webProvider", "searxUrl", "autoWeb", "pjId", "lmCfg", "secOpen", "secOpen2", "modelsVer"];

// Which part of the app a cached URL belongs to.
export function classify(cacheName, url, origin) {
  if (cacheName === "transformers-cache") {
    const m = url.match(/^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/resolve\//);
    return { group: "models", key: m ? m[1] : "other model files" };
  }
  if (cacheName === "ext-files") {
    const m = url.match(/\/ext\/([a-z0-9._-]+?)-r\d+\//i);
    return { group: "ext", key: m ? m[1] : "unknown" };
  }
  if (cacheName === "vendor-cache") return { group: "libs", key: "libs" };
  if (cacheName.startsWith("doclab")) {
    let same = false;
    try { same = new URL(url).origin === origin; } catch {}
    return same ? { group: "app", key: "app" } : { group: "libs", key: "libs" };
  }
  return { group: "other", key: cacheName };
}

// items: [{ cache, url, bytes | null }]
export function summarize(items, origin) {
  const g = { app: { count: 0, bytes: 0 }, libs: { count: 0, bytes: 0 }, models: new Map(), ext: new Map(), other: new Map() };
  let total = 0, unknown = 0;
  for (const it of items) {
    const { group, key } = classify(it.cache, it.url, origin), b = it.bytes ?? 0;
    if (it.bytes == null) unknown++;
    total += b;
    if (group === "app" || group === "libs") { g[group].count++; g[group].bytes += b; continue; }
    const cur = g[group].get(key) || { count: 0, bytes: 0 };
    cur.count++; cur.bytes += b;
    g[group].set(key, cur);
  }
  return { groups: g, total, unknown };
}

export const sumMap = m => [...m.values()].reduce((a, x) => ({ count: a.count + x.count, bytes: a.bytes + x.bytes }), { count: 0, bytes: 0 });
export const cacheVersion = names => names.filter(n => /^doclab-v\d+$/.test(n)).sort((a, b) => parseInt(b.slice(8)) - parseInt(a.slice(8)))[0] || null;
