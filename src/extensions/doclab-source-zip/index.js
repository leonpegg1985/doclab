// doclab-source-zip: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
let scope = null;
// Minimal ZIP reader (store + deflate, ZIP64). Works on a Blob/File, so large archives are not loaded into memory at once.
const SKIP = /(^|\/)(__MACOSX|\.git|node_modules)(\/|$)|(^|\/)\.DS_Store$/;
const clean = n => n.replace(/\\/g, "/").replace(/^\/+/, "");

async function openZip(blob) {
  const size = blob.size;
  if (size < 22) throw new Error("This doesn't look like a ZIP file.");
  const tailLen = Math.min(size, 65535 + 22 + 20 + 64);
  const tail = new DataView(await blob.slice(size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This doesn't look like a ZIP file.");
  let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF) {
    const loc = eocd - 20;
    if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw new Error("Unsupported ZIP64 layout.");
    const at = Number(tail.getBigUint64(loc + 8, true)), rec = new DataView(await blob.slice(at, at + 56).arrayBuffer());
    if (rec.getUint32(0, true) !== 0x06064b50) throw new Error("Corrupt ZIP64 directory.");
    count = Number(rec.getBigUint64(32, true)); cdSize = Number(rec.getBigUint64(40, true)); cdOff = Number(rec.getBigUint64(48, true));
  }
  const buf = await blob.slice(cdOff, cdOff + cdSize).arrayBuffer(), cd = new DataView(buf), bytes = new Uint8Array(buf), dec = new TextDecoder("utf-8");
  const entries = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error("Corrupt ZIP directory.");
    const e = { flags: cd.getUint16(p + 8, true), method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), usize: cd.getUint32(p + 24, true), offset: cd.getUint32(p + 42, true) };
    const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    const name = clean(dec.decode(bytes.subarray(p + 46, p + 46 + nl)));
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end;) {      // ZIP64 extra field
      const id = cd.getUint16(x, true), len = cd.getUint16(x + 2, true);
      if (id === 1) {
        let o = x + 4;
        if (e.usize === 0xFFFFFFFF) { e.usize = Number(cd.getBigUint64(o, true)); o += 8; }
        if (e.csize === 0xFFFFFFFF) { e.csize = Number(cd.getBigUint64(o, true)); o += 8; }
        if (e.offset === 0xFFFFFFFF) { e.offset = Number(cd.getBigUint64(o, true)); }
      }
      x += 4 + len;
    }
    p += 46 + nl + xl + cl;
    if (!name || name.endsWith("/") || SKIP.test(name) || name.split("/").includes("..")) continue;
    entries.push({ name, ...e });
  }
  return {
    entries,
    async read(e, maxBytes = 64e6) {
      if (e.flags & 1) throw new Error("Encrypted ZIP entries aren't supported.");
      if (e.usize > maxBytes) throw new Error(`${e.name} is larger than ${Math.round(maxBytes / 1e6)} MB.`);
      const lh = new DataView(await blob.slice(e.offset, e.offset + 30).arrayBuffer());
      if (lh.getUint32(0, true) !== 0x04034b50) throw new Error("Corrupt ZIP entry.");
      const start = e.offset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), raw = blob.slice(start, start + e.csize);
      if (e.method === 0) return new Uint8Array(await raw.arrayBuffer());
      if (e.method === 8) {
        if (typeof DecompressionStream === "undefined") throw new Error("This browser can't unzip compressed files.");
        return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      }
      throw new Error(`Unsupported ZIP compression (method ${e.method}).`);
    },
    async text(e, maxBytes) { return new TextDecoder("utf-8").decode(await this.read(e, maxBytes)).replace(/^\uFEFF/, ""); },
  };
}

const zips = new WeakMap();
async function zipFor(cfg, ctx) {
  const key = cfg.file || cfg;
  if (zips.has(key) && zips.get(key).src === (cfg.file || cfg.url)) return zips.get(key).zip;
  let blob = cfg.file;
  if (!blob) {
    if (!cfg.url) throw new Error("Choose a ZIP file or enter its address.");
    ctx.progress("Downloading the archive…");
    const r = await ctx.fetch(cfg.url);
    if (!r.ok) throw new Error(`Download failed: ${r.status} ${r.statusText || ""}`.trim());
    blob = await r.blob();
  }
  const zip = await openZip(blob);
  zips.set(key, { src: cfg.file || cfg.url, zip });
  return zip;
}
function install(scope, util, ctx) {
  const { normalizePath } = util;
  scope.registerSource({
    fetch: (url, init) => ctx.net.fetch(url, init),   // network access is checked against this extension's manifest "hosts"
    id: "zip", label: "ZIP archive",
    description: "Imports Markdown files from a ZIP file on your device or from a link to one (the server must allow cross-origin downloads). GitHub and GitLab source archives work.",
    fields: [
      { id: "file", label: "ZIP file", type: "file", accept: ".zip,application/zip" },
      { id: "url", label: "…or a link to a ZIP", placeholder: "https://example.com/docs.zip" },
      { id: "path", label: "Folder inside the archive", placeholder: "whole archive, e.g. docs" },
      { id: "stripRoot", label: "Ignore the single top-level folder", type: "boolean", default: true, help: "Source archives from GitHub or GitLab wrap everything in one folder." },
    ],
    describe: cfg => ({ label: cfg.file?.name || cfg.url || "ZIP archive", path: normalizePath(cfg.path || ""), host: cfg.url ? (() => { try { return new URL(cfg.url).host; } catch { return ""; } })() : "" }),
    resyncable: cfg => !!cfg.url && !cfg.file,
    persist: ({ file, ...rest }) => rest,
    async list(cfg, ctx) {
      const z = await zipFor(cfg, ctx), names = z.entries.map(e => e.name);
      let strip = "";
      if (cfg.stripRoot !== false && names.length) {
        const tops = new Set(names.map(n => n.split("/")[0]));
        if (tops.size === 1 && names.every(n => n.includes("/"))) strip = [...tops][0] + "/";
      }
      return { files: z.entries.map(e => ({ path: e.name.slice(strip.length), size: e.usize, _e: e })).filter(f => f.path), root: normalizePath(cfg.path || ""), meta: {} };
    },
    async read(cfg, file, ctx) { return (await zipFor(cfg, ctx)).text(file._e); },
  });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
