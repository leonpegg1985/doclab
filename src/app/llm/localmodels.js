// Local model folder + ZIP export helpers (no DOM). Used by app.js; the service worker half lives in sw-models.js.
export const DEFAULT_BASE = "models/";
export const MODEL_CACHE = "transformers-cache";

export const fmtSize = b => {
  if (!Number.isFinite(b) || b < 0) return "–";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (i === 0 ? b.toFixed(0) : b >= 100 ? b.toFixed(0) : b.toFixed(1)) + " " + u[i];
};

// "models/" or "http://localhost:3000/models" -> absolute URL with a trailing slash
export function resolveBase(base, href) {
  const b = String(base || DEFAULT_BASE).trim() || DEFAULT_BASE;
  return new URL(b.endsWith("/") ? b : b + "/", href).href;
}

// https://huggingface.co/<owner>/<repo>/resolve/<rev>/<path> -> { repo, path }
const HF = /^https?:\/\/(?:huggingface\.co|hf\.co)\/([^/?#]+)\/([^/?#]+)\/resolve\/[^/?#]+\/([^?#]+)/;
export function parseHfUrl(url) {
  const m = HF.exec(url);
  if (!m) return null;
  try {
    const parts = m[3].split("/").map(decodeURIComponent);
    if (parts.some(p => !p || p === "." || p === "..")) return null;
    return { repo: `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`, path: parts.join("/") };
  } catch { return null; }
}

// Is there a usable copy of this model in the local folder? (config.json must exist and be real JSON, not an HTML fallback page)
export async function probeLocal(id, base, fetchFn = fetch) {
  const url = new URL(`${id}/config.json`, base).href;
  try {
    const r = await fetchFn(url, { cache: "no-store" });
    if (!r.ok) return { ok: false, url, reason: `HTTP ${r.status}` };
    const text = await r.text();
    if (/^\s*</.test(text)) return { ok: false, url, reason: "the server returned a web page" };
    JSON.parse(text);
    return { ok: true, url };
  } catch (e) { return { ok: false, url, reason: e.message }; }
}

export async function listCachedModelFiles(cacheStorage = globalThis.caches, name = MODEL_CACHE) {
  if (!(await cacheStorage.has?.(name) ?? true)) return [];
  const cache = await cacheStorage.open(name), out = [];
  for (const req of await cache.keys()) {
    const p = parseHfUrl(req.url);
    if (!p) continue;
    const res = await cache.match(req);
    if (!res || !res.ok) continue;
    let size = Number(res.headers.get("content-length"));
    if (!(size > 0)) size = (await res.blob()).size;
    out.push({ ...p, size, req, mtime: Date.parse(res.headers.get("last-modified") || "") || Date.now() });
  }
  return out;
}
export function groupByRepo(files) {
  const m = new Map();
  for (const f of files) {
    const g = m.get(f.repo) || { files: [], bytes: 0 };
    g.files.push(f); g.bytes += f.size;
    m.set(f.repo, g);
  }
  return m;
}

/* ───────── ZIP writing (store only, ZIP64 when needed, streaming-friendly) ───────── */
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32Update(crc, buf) {
  let c = (crc ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export async function crc32OfBlob(blob, onBytes, signal) {
  const r = blob.stream().getReader();
  let crc = 0;
  for (;;) {
    if (signal?.aborted) { r.cancel().catch(() => {}); throw new DOMException("Export cancelled", "AbortError"); }
    const { done, value } = await r.read();
    if (done) break;
    crc = crc32Update(crc, value);
    onBytes?.(value.length);
  }
  return crc;
}

const enc = new TextEncoder();
const dosTime = d => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

export class ZipWriter {
  constructor(sink, { zip64At = 0xFFFFFFFF } = {}) { this.sink = sink; this.pos = 0; this.entries = []; this.lim = zip64At; }
  async _w(part) { await this.sink.write(part); this.pos += part.size ?? part.byteLength; }

  async addBlob(name, blob, { crc, mtime = new Date() } = {}) {
    const nameB = enc.encode(name), size = blob.size, big = size >= this.lim, { time, date } = dosTime(new Date(mtime));
    const extra = big ? new Uint8Array(20) : new Uint8Array(0);
    if (big) { const v = new DataView(extra.buffer); v.setUint16(0, 1, true); v.setUint16(2, 16, true); v.setBigUint64(4, BigInt(size), true); v.setBigUint64(12, BigInt(size), true); }
    const h = new Uint8Array(30 + nameB.length + extra.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, big ? 45 : 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, crc >>> 0, true);
    v.setUint32(18, big ? 0xFFFFFFFF : size, true); v.setUint32(22, big ? 0xFFFFFFFF : size, true);
    v.setUint16(26, nameB.length, true); v.setUint16(28, extra.length, true);
    h.set(nameB, 30); h.set(extra, 30 + nameB.length);
    const offset = this.pos;
    await this._w(h);
    await this._w(blob);
    this.entries.push({ nameB, size, big, crc: crc >>> 0, time, date, offset });
  }

  async finish() {
    const cdStart = this.pos;
    for (const e of this.entries) {
      const bigOff = e.offset >= this.lim, fields = [];
      if (e.big) fields.push(e.size, e.size);
      if (bigOff) fields.push(e.offset);
      const extra = new Uint8Array(fields.length ? 4 + 8 * fields.length : 0);
      if (fields.length) { const x = new DataView(extra.buffer); x.setUint16(0, 1, true); x.setUint16(2, 8 * fields.length, true); fields.forEach((f, i) => x.setBigUint64(4 + 8 * i, BigInt(f), true)); }
      const c = new Uint8Array(46 + e.nameB.length + extra.length), v = new DataView(c.buffer), z = e.big || bigOff;
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, z ? 45 : 20, true); v.setUint16(6, z ? 45 : 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, 0, true);
      v.setUint16(12, e.time, true); v.setUint16(14, e.date, true); v.setUint32(16, e.crc, true);
      v.setUint32(20, e.big ? 0xFFFFFFFF : e.size, true); v.setUint32(24, e.big ? 0xFFFFFFFF : e.size, true);
      v.setUint16(28, e.nameB.length, true); v.setUint16(30, extra.length, true);
      v.setUint32(42, bigOff ? 0xFFFFFFFF : e.offset, true);
      c.set(e.nameB, 46); c.set(extra, 46 + e.nameB.length);
      await this._w(c);
    }
    const cdSize = this.pos - cdStart, n = this.entries.length;
    const z64 = n > 0xFFFE || cdStart >= this.lim || cdSize >= this.lim;
    if (z64) {
      const r = new Uint8Array(56 + 20), v = new DataView(r.buffer);
      v.setUint32(0, 0x06064b50, true); v.setBigUint64(4, 44n, true); v.setUint16(12, 45, true); v.setUint16(14, 45, true);
      v.setBigUint64(24, BigInt(n), true); v.setBigUint64(32, BigInt(n), true); v.setBigUint64(40, BigInt(cdSize), true); v.setBigUint64(48, BigInt(cdStart), true);
      v.setUint32(56, 0x07064b50, true); v.setBigUint64(64, BigInt(this.pos), true); v.setUint32(72, 1, true);
      await this._w(r);
    }
    const e = new Uint8Array(22), v = new DataView(e.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, z64 ? 0xFFFF : n, true); v.setUint16(10, z64 ? 0xFFFF : n, true);
    v.setUint32(12, z64 ? 0xFFFFFFFF : cdSize, true); v.setUint32(16, z64 ? 0xFFFFFFFF : cdStart, true);
    await this._w(e);
  }
}

// Sinks: collect Blob parts (Blobs are referenced, not copied) or stream into a FileSystemWritableFileStream.
export const blobSink = () => { const parts = []; return { write: p => { parts.push(p); }, toBlob: () => new Blob(parts, { type: "application/zip" }) }; };
export const fileSink = writable => ({ write: p => writable.write(p) });

// files: [{ repo, path, req, size, mtime }]  ->  models/<owner>/<repo>/<path> inside the archive
export async function exportModelsZip({ cache, files, sink, onProgress, signal, zip64At }) {
  const zip = new ZipWriter(sink, { zip64At });
  const total = files.reduce((a, f) => a + (f.size || 0), 0);
  let done = 0, bytes = 0, last = 0;
  for (const f of files) {
    if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
    const res = await cache.match(f.req);
    if (!res) continue;
    const blob = await res.blob();
    const report = n => { const now = Date.now(); if (now - last > 120) { last = now; onProgress?.({ file: f, index: done, count: files.length, bytes: bytes + n, total }); } };
    let seen = 0;
    const crc = await crc32OfBlob(blob, n => { seen += n; report(seen); }, signal);
    await zip.addBlob(`models/${f.repo}/${f.path}`, blob, { crc, mtime: f.mtime });
    done++; bytes += blob.size;
    onProgress?.({ file: f, index: done, count: files.length, bytes, total });
  }
  await zip.finish();
  return { files: done, bytes, size: zip.pos };
}
