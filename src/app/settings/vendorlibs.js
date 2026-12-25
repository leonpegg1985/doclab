// Helpers for the library cache: list what the service worker cached, and export it as a project-ready ZIP (no DOM).
export const LIB_CACHE = "vendor-cache";
const LIB_URL = /^https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|cdnjs\.cloudflare\.com)\//;

export const fmtLibSize = b => {
  if (!Number.isFinite(b) || b < 0) return "–";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (i === 0 ? b.toFixed(0) : b >= 100 ? b.toFixed(0) : b.toFixed(1)) + " " + u[i];
};

// https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js -> vendor/cdn.jsdelivr.net/npm/marked/lib/marked.esm.js
export function libZipPath(url) {
  const u = new URL(url);
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch {}
  return `vendor/${u.host}${p}`;
}

// Everything cached from a library CDN: the dedicated cache plus entries older app versions stored in their own caches.
export async function listLibraries(cs = globalThis.caches) {
  const seen = new Map();
  for (const name of await cs.keys()) {
    if (name !== LIB_CACHE && !name.startsWith("doclab")) continue;
    const cache = await cs.open(name);
    for (const req of await cache.keys()) {
      const url = req.url.split("#")[0];
      if (!LIB_URL.test(url) || seen.has(url)) continue;
      const res = await cache.match(req);
      if (!res || !res.ok) continue;
      let size = Number(res.headers.get("content-length"));
      if (!(size > 0)) size = (await res.blob()).size;
      seen.set(url, { url, path: libZipPath(url), size, cache: name, req });
    }
  }
  return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path));
}

// How many of these libraries exist in the project's vendor folder? (a server's HTML fallback page doesn't count)
export async function checkVendored(items, base, fetchFn = fetch) {
  let found = 0;
  for (const it of items) {
    try {
      const r = await fetchFn(new URL(it.path, base).href, { cache: "no-store" });
      const html = /text\/html/i.test(r.headers.get("content-type") || "") && !/\.html?$/i.test(it.path);
      r.body?.cancel?.().catch?.(() => {});
      if (r.ok && !html) found++;
    } catch {}
  }
  return { found, total: items.length };
}

const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = T[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

// Minimal "store" ZIP (libraries are small, so no ZIP64 or streaming is needed).
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const nameB = enc.encode(f.name), crc = crc32(f.data), n = nameB.length;
    const h = new Uint8Array(30 + n), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
    v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, crc, true);
    v.setUint32(18, f.data.length, true); v.setUint32(22, f.data.length, true); v.setUint16(26, n, true);
    h.set(nameB, 30);
    const c = new Uint8Array(46 + n), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true); cv.setUint32(24, f.data.length, true); cv.setUint16(28, n, true); cv.setUint32(42, off, true);
    c.set(nameB, 46);
    parts.push(h, f.data); central.push(c);
    off += h.length + f.data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0), e = new Uint8Array(22), ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  return new Blob([...parts, ...central, e], { type: "application/zip" });
}

// ZIP with vendor/<host>/<path> for every cached library plus vendor/manifest.json (url, size, sha-256).
export async function buildLibZip(items, cs = globalThis.caches) {
  const files = [], manifest = [];
  for (const it of items) {
    const res = await (await cs.open(it.cache)).match(it.req);
    if (!res) continue;
    const data = new Uint8Array(await (await res.blob()).arrayBuffer());
    let sha256 = null;
    try { sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map(b => b.toString(16).padStart(2, "0")).join(""); } catch {}
    files.push({ name: it.path, data });
    manifest.push({ url: it.url, file: it.path, bytes: data.length, sha256 });
  }
  files.push({ name: "vendor/manifest.json", data: new TextEncoder().encode(JSON.stringify({ generated: new Date().toISOString(), files: manifest }, null, 2)) });
  return zipStore(files);
}
