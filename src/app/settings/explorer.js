// Data explorer model: turns IndexedDB stores, Cache Storage and localStorage into trees, previews and actions (no DOM).
export const fmtSize = b => {
  if (!Number.isFinite(b) || b < 0) return "–";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (i === 0 ? b.toFixed(0) : b >= 100 ? b.toFixed(0) : b.toFixed(1)) + " " + u[i];
};

// What each database store holds and what may be deleted from the explorer.
// Chats, projects and extensions are read-only here: deleting them behind the app's back would leave it inconsistent.
export const STORES = {
  docs:     { label: "Documents",           note: "Your pages",                              kind: "path",  del: true },
  chats:    { label: "Chats",               note: "Conversation history (read-only here)",   kind: "label", title: ["title"] },
  projects: { label: "Coding projects",     note: "Files extracted from chats (read-only here)", kind: "label", title: ["name", "title"] },
  ext:      { label: "Extensions",          note: "Installed extensions (read-only here)",   kind: "label", title: ["name", "id"] },
  idx:      { label: "Search index",        note: "Rebuilt automatically",                   kind: "path",  del: true, derived: true },
  kg:       { label: "Knowledge graph",     note: "Rebuilt automatically",                   kind: "path",  del: true, derived: true },
  meta:     { label: "Layout & statistics", note: "Tree layout, index statistics",           kind: "plain" },
};

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/* ───── tree model ───── */
// items: [{ segs: string[], ref }]  ->  trie whose nodes carry label, segs, children, count and (for records) ref
export function buildTrie(items) {
  const root = { label: "", segs: [], children: new Map(), count: 0 };
  for (const it of items) {
    let n = root;
    n.count++;
    it.segs.forEach((s, i) => {
      let c = n.children.get(s);
      if (!c) { c = { label: s, segs: it.segs.slice(0, i + 1), children: new Map(), count: 0 }; n.children.set(s, c); }
      c.count++;
      n = c;
    });
    n.ref = it.ref;
  }
  return root;
}
export const childrenOf = n => [...n.children.values()].sort((a, b) => ((b.children.size > 0) - (a.children.size > 0)) || collator.compare(a.label, b.label));
export function descendants(n) {
  const out = [];
  (function walk(x) { if (x.ref !== undefined) out.push(x.ref); for (const c of x.children.values()) walk(c); })(n);
  return out;
}
// sets node.hit (own label matches) and node.sub (something below matches)
export function markMatches(root, q) {
  q = String(q || "").trim().toLowerCase();
  (function walk(n) {
    n.hit = !!q && n.label.toLowerCase().includes(q);
    let sub = false;
    for (const c of n.children.values()) { walk(c); if (c.hit || c.sub) sub = true; }
    n.sub = sub;
  })(root);
}
export const segsOfKey = key => String(key).split("/").filter(Boolean).length ? String(key).split("/").filter(Boolean) : [String(key)];
export function cacheSegs(url, origin) {
  try {
    const u = new URL(url), segs = [u.host === origin ? u.host + " (this app)" : u.host, ...u.pathname.split("/").filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } })];
    if (segs.length === 1) segs.push("/");
    if (u.search) segs[segs.length - 1] += u.search;
    return segs;
  } catch { return [url]; }
}

/* ───── previews ───── */
const replacer = (k, v) =>
  v instanceof ArrayBuffer ? { "[ArrayBuffer]": v.byteLength } :
  ArrayBuffer.isView(v) ? { ["[" + v.constructor.name + "]"]: v.byteLength } :
  (typeof Blob !== "undefined" && v instanceof Blob) ? { "[Blob]": v.size, type: v.type } :
  v instanceof Map ? Object.fromEntries(v) : v instanceof Set ? [...v] : typeof v === "bigint" ? String(v) : v;
export function previewJson(v, limit = 65536) {
  let s;
  try { s = JSON.stringify(v, replacer, 2); } catch (e) { s = String(v); }
  if (s === undefined) s = String(v);
  return { text: s.slice(0, limit), truncated: s.length > limit, total: s.length };
}
export function estimateBytes(v, depth = 0) {
  if (v == null) return 0;
  switch (typeof v) {
    case "string": return v.length * (/[^\x00-\x7f]/.test(v.slice(0, 64)) ? 2 : 1);
    case "number": return 8;
    case "boolean": return 4;
    case "bigint": return 8;
  }
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v.byteLength;
  if (typeof Blob !== "undefined" && v instanceof Blob) return v.size;
  if (depth > 12) return 0;
  let n = 0;
  if (v instanceof Map) { for (const [k, x] of v) n += estimateBytes(k, depth + 1) + estimateBytes(x, depth + 1); return n; }
  if (Array.isArray(v) || v instanceof Set) { for (const x of v) n += estimateBytes(x, depth + 1); return n; }
  for (const k in v) n += k.length + estimateBytes(v[k], depth + 1);
  return n;
}
export function hexDump(bytes, n = 256) {
  const lines = [];
  for (let i = 0; i < Math.min(bytes.length, n); i += 16) {
    const row = [...bytes.slice(i, i + 16)];
    lines.push(i.toString(16).padStart(6, "0") + "  " + row.map(b => b.toString(16).padStart(2, "0")).join(" ").padEnd(47) + "  " + row.map(b => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join(""));
  }
  return lines.join("\n");
}
export const isTextual = (type, path) => /^text\/|json|javascript|ecmascript|xml|svg|yaml|markdown/i.test(type || "") || /\.(m?js|json|css|html?|md|txt|svg|xml|map|ya?ml|jinja|csv)$/i.test(path || "");

/* ───── data source ───── */
// idb: { storeNames(), count(s), keys(s), get(s,k), all(s), del(s,k), scan(s,pageSize,fn) }
export function createSource({ idb, cacheStorage, storage, origin }) {
  const info = name => STORES[name] || { label: name, note: "", kind: "plain" };
  const ls = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).sort();
  const openCache = n => cacheStorage.open(n);

  return {
    info,
    canDelete(ref) { return ref.t === "cache" || ref.t === "ls" || (ref.t === "idb" && !!info(ref.store).del); },

    async roots() {
      const stores = [];
      for (const name of idb.storeNames()) stores.push({ id: "s:" + name, kind: "container", container: { id: "s:" + name, type: "store", name }, label: info(name).label, note: info(name).note, count: await idb.count(name) });
      const caches = [];
      for (const name of (await cacheStorage.keys()).sort()) caches.push({ id: "c:" + name, kind: "container", container: { id: "c:" + name, type: "cache", name }, label: name, note: "", count: (await (await openCache(name)).keys()).length });
      return [
        { id: "g:idb", kind: "group", label: "Databases", note: "IndexedDB · doclab", children: stores },
        { id: "g:cache", kind: "group", label: "Cache Storage", note: "Downloaded files", children: caches },
        { id: "l", kind: "container", container: { id: "l", type: "ls" }, label: "Local storage", note: "Preferences", count: storage.length },
      ];
    },

    async loadTrie(c) {
      if (c.type === "store") {
        const meta = info(c.name);
        if (meta.kind === "label") {
          const all = await idb.all(c.name);
          return buildTrie(all.map(v => {
            const title = meta.title.map(k => v?.[k]).find(Boolean) || "(untitled)";
            const key = v?.id ?? v?.name ?? v?.key;
            return { segs: [`${title}  ·  ${String(key).slice(0, 8)}`], ref: { t: "idb", store: c.name, key } };
          }));
        }
        const keys = await idb.keys(c.name);
        return buildTrie(keys.map(k => ({ segs: meta.kind === "path" ? segsOfKey(k) : [String(k)], ref: { t: "idb", store: c.name, key: k } })));
      }
      if (c.type === "cache") {
        const cache = await openCache(c.name);
        return buildTrie((await cache.keys()).map(req => ({ segs: cacheSegs(req.url, origin), ref: { t: "cache", cache: c.name, url: req.url, req } })));
      }
      return buildTrie(ls().map(k => ({ segs: [k], ref: { t: "ls", key: k } })));
    },

    async detail(ref, { limit = 65536 } = {}) {
      if (ref.t === "ls") {
        const v = storage.getItem(ref.key) ?? "";
        let body;
        try { body = { kind: "text", ...previewJson(JSON.parse(v), limit) }; } catch { body = { kind: "text", text: v.slice(0, limit), truncated: v.length > limit, total: v.length }; }
        return { title: ref.key, rows: [["Where", "Local storage"], ["Size", fmtSize(v.length * 2)], ["Characters", String(v.length)]], body, text: v };
      }
      if (ref.t === "cache") {
        const res = await (await openCache(ref.cache)).match(ref.req || ref.url);
        if (!res) return { title: ref.url, rows: [["Status", "No longer in the cache"]], body: { kind: "none" } };
        const type = res.headers.get("content-type") || "", blob = await res.blob(), path = new URL(ref.url).pathname;
        const rows = [["URL", ref.url], ["Cache", ref.cache], ["Status", `${res.status} ${res.statusText || ""}`.trim()], ["Type", type || "unknown"], ["Size", fmtSize(blob.size)]];
        const lm = res.headers.get("last-modified"); if (lm) rows.push(["Last modified", lm]);
        const src = res.headers.get("x-doclab-source"); if (src) rows.push(["Served from", src]);
        let body = { kind: "none" };
        if (blob.size === 0) body = { kind: "text", text: "", truncated: false, total: 0 };
        else if (/^image\//i.test(type) && blob.size < 5e6) body = { kind: "image", blob };
        else if (isTextual(type, path)) { const t = await blob.slice(0, limit).text(); body = { kind: "text", text: t, truncated: blob.size > limit, total: blob.size }; }
        else body = { kind: "hex", text: hexDump(new Uint8Array(await blob.slice(0, 256).arrayBuffer())), note: "Binary file: first 256 bytes", total: blob.size };
        return { title: path.split("/").pop() || ref.url, rows, body, blob };
      }
      const v = await idb.get(ref.store, ref.key), meta = info(ref.store);
      const rows = [["Store", `${meta.label} (${ref.store})`], ["Key", String(ref.key)], ["Approx. size", fmtSize(estimateBytes(v))]];
      if (ref.store === "docs" && v && typeof v.text === "string") {
        for (const k of ["title", "source", "ver"]) if (v[k]) rows.push([k === "ver" ? "Version" : k[0].toUpperCase() + k.slice(1), String(v[k])]);
        rows.push(["Characters", v.text.length.toLocaleString()]);
        return { title: String(ref.key), rows, body: { kind: "text", text: v.text.slice(0, limit), truncated: v.text.length > limit, total: v.text.length }, text: v.text, page: String(ref.key) };
      }
      if (v && typeof v === "object") for (const k of ["title", "name", "updated", "created"]) if (v[k] != null && typeof v[k] !== "object") rows.push([k[0].toUpperCase() + k.slice(1), String(v[k])]);
      return { title: String(ref.key), rows, body: { kind: "text", ...previewJson(v, limit) }, json: v };
    },

    async remove(ref) {
      if (!this.canDelete(ref)) throw new Error("This item is managed by the app and can't be deleted here.");
      if (ref.t === "ls") storage.removeItem(ref.key);
      else if (ref.t === "cache") await (await openCache(ref.cache)).delete(ref.req || ref.url);
      else await idb.del(ref.store, ref.key);
    },

    // total bytes of a container (reads values in pages so memory stays flat)
    async measure(c, onProgress) {
      let bytes = 0, n = 0;
      if (c.type === "store") await idb.scan(c.name, 50, async page => { for (const v of page) bytes += estimateBytes(v); n += page.length; onProgress?.(n); });
      else if (c.type === "cache") {
        const cache = await openCache(c.name);
        for (const req of await cache.keys()) {
          const r = await cache.match(req);
          let len = Number(r?.headers.get("content-length"));
          if (!(len > 0) && r) len = (await r.blob()).size;
          bytes += len || 0; onProgress?.(++n);
        }
      } else for (const k of ls()) bytes += (k.length + (storage.getItem(k) || "").length) * 2;
      return bytes;
    },

    fileFor(ref, d) {
      if (ref.t === "cache") return { name: d.title || "file", blob: d.blob };
      if (ref.t === "ls") return { name: ref.key + ".txt", blob: new Blob([d.text ?? ""], { type: "text/plain" }) };
      if (ref.store === "docs") return { name: String(ref.key).replace(/[\\/:*?"<>|]+/g, "_") + (/\.\w+$/.test(ref.key) ? "" : ".md"), blob: new Blob([d.text ?? ""], { type: "text/markdown" }) };
      return { name: `${ref.store}-${String(ref.key).replace(/[\\/:*?"<>|]+/g, "_")}.json`, blob: new Blob([JSON.stringify(d.json ?? null, replacer, 2)], { type: "application/json" }) };
    },
  };
}
