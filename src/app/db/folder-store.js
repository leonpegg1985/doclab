// Stores documents as Markdown files in a folder on the user's disk.
// `root` is a FileSystemDirectoryHandle (File System Access API). Nothing here touches the page, so it can be tested with a stand-in handle.
//
// Layout: a page named "guide/intro" is the file guide/intro.md; a page whose name already ends in .md/.markdown/.txt keeps it.
// The page names and their extra fields (source, url, a version stamp...) are kept in .doclab/docs.json next to the pages, so the files stay plain Markdown.
// A file that is not listed there (added by hand) becomes a page named after its path, extension included.
const NOTE_EXT = /\.(md|markdown|txt)$/i;
const META_DIR = ".doclab", META_FILE = "docs.json";
const MAX_FILES = 20000, SKIP_DIRS = new Set(["node_modules"]);
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/**
 * Makes one part of a path safe on Windows, macOS and Linux: forbidden characters become `_`, trailing dots and spaces go, reserved device names (`con`, `nul`, `com1` …)
 * get a `_` prefix, `.` and `..` become `_`, and names over 120 characters are shortened (keeping a short extension).
 * @param {string} seg
 * @returns {string}
 * @example
 * safeSegment("a:b?c");   // "a_b_c"
 * safeSegment("con");     // "_con"
 * safeSegment("..");      // "_"
 */
export function safeSegment(seg) {
  let s = String(seg).replace(/[<>:"|?*\\\x00-\x1f]/g, "_").replace(/[. ]+$/, "").trim();
  if (!s || s === "." || s === "..") s = "_";
  if (RESERVED.test(s)) s = "_" + s;
  if (s.length > 120) { const ext = /\.\w{1,8}$/.exec(s)?.[0] || ""; s = s.slice(0, 120 - ext.length) + ext; }
  return s;
}
/**
 * The file path for a page name: every part made safe, and `.md` added unless the name already ends in `.md`, `.markdown` or `.txt`.
 * @param {string} name
 * @returns {string}
 * @example
 * pathForName("guide/intro");       // "guide/intro.md"
 * pathForName("notes/todo.txt");    // "notes/todo.txt"
 * pathForName("a/b:c");             // "a/b_c.md"
 */
export function pathForName(name) {
  const segs = String(name).split("/").filter(Boolean).map(safeSegment);
  if (!segs.length) segs.push("untitled");
  if (!NOTE_EXT.test(segs.at(-1))) segs[segs.length - 1] += ".md";
  return segs.join("/");
}

async function* walk(dir, prefix = "") {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith(".") || SKIP_DIRS.has(name)) continue;
    if (h.kind === "directory") yield* walk(h, prefix + name + "/");
    else if (NOTE_EXT.test(name)) yield { path: prefix + name, handle: h };
  }
}
async function dirAt(root, segs, create) {
  let d = root;
  for (const s of segs) d = await d.getDirectoryHandle(s, { create });
  return d;
}
const isMissing = e => e?.name === "NotFoundError" || e?.name === "TypeMismatchError";

/**
 * Keeps pages as Markdown files in a folder on the user's disk, with the same four functions as the browser's database (`load`, `put`, `putMany`, `remove`) so the app
 * can use either. Pages are plain `.md` files in the folder's own sub-folders (a page named `guide/intro` is `guide/intro.md`); the names and extra fields that do not fit
 * in a file (source, address, version stamp) are kept in `.doclab/docs.json`. Files added by hand appear as pages named after their path, hidden folders and `node_modules`
 * are skipped, and at most 20 000 files are read. Names that map to one path get ` (2)`, ` (3)` … so no page overwrites another.
 * @param {FileSystemDirectoryHandle} root The folder.
 * @param {{ hash?: (text: string) => string, concurrency?: number, saveDelay?: number }} [options] `hash` fingerprints text (default: its length), `concurrency` is how many files are
 *   read or written at once (default 8), `saveDelay` how long `docs.json` waits after a change (default 400 ms).
 * @returns {{
 *   load: (onProgress?: (n: number) => void) => Promise<object[]>,
 *   put: (rec: object) => Promise<void>,
 *   putMany: (recs: object[]) => Promise<void>,
 *   remove: (names: string[]) => Promise<void>,
 *   hasChanges: () => Promise<boolean>,
 *   truncated: boolean,
 *   flush: () => Promise<void>,
 *   root: FileSystemDirectoryHandle }}
 *   `load` reads every page (a file whose size and modification time did not change is not read again); `remove` also deletes folders that became empty;
 *   `hasChanges` tells whether anything was added, removed or changed outside the app without reading the files; `truncated` is true when the file limit was hit; `flush` writes `docs.json` now.
 */
export function createFolderStore(root, { hash = s => String(s.length), concurrency = 8, saveDelay = 400 } = {}) {
  const cache = new Map();       // path -> { size, lastModified, text }
  const nameOf = new Map();      // path.toLowerCase() -> page name
  const pathOf = new Map();      // page name -> path
  let meta = {};                 // page name -> { file?, h?, ...extra fields }
  let metaTimer = null, metaWrite = Promise.resolve(), truncated = false, metaLoaded = false;

  async function readMeta() {
    try {
      const fh = await (await root.getDirectoryHandle(META_DIR)).getFileHandle(META_FILE);
      const data = JSON.parse(await (await fh.getFile()).text());
      return data && typeof data.docs === "object" && !Array.isArray(data.docs) ? data.docs : {};
    } catch { return {}; }          // missing or damaged: the pages are still there, only their extra fields are lost
  }
  // docs.json is read once; after that the in-memory copy is the truth (its file is written a moment after each change)
  async function ensureMeta() { if (!metaLoaded) { meta = await readMeta(); metaLoaded = true; } }
  function writeMetaNow() {
    clearTimeout(metaTimer); metaTimer = null;
    const payload = JSON.stringify({ version: 1, docs: meta }, null, 1);
    metaWrite = metaWrite.catch(() => {}).then(async () => {
      if (!Object.keys(meta).length && !(await root.getDirectoryHandle(META_DIR).then(() => true, () => false))) return;
      const fh = await (await root.getDirectoryHandle(META_DIR, { create: true })).getFileHandle(META_FILE, { create: true });
      const w = await fh.createWritable(); await w.write(payload); await w.close();
    });
    return metaWrite;
  }
  const scheduleMeta = () => { clearTimeout(metaTimer); metaTimer = setTimeout(() => { writeMetaNow().catch(e => console.warn("[folder] could not save .doclab/docs.json:", e)); }, saveDelay); };

  function claim(name, path) { pathOf.set(name, path); nameOf.set(path.toLowerCase(), name); }
  function release(name) { const p = pathOf.get(name); if (p) { nameOf.delete(p.toLowerCase()); pathOf.delete(name); } return p; }
  function freePath(name) {
    const want = pathForName(name);
    let p = want, n = 2;
    while (nameOf.has(p.toLowerCase()) && nameOf.get(p.toLowerCase()) !== name) {
      const dot = want.lastIndexOf("."), slash = want.lastIndexOf("/");
      p = dot > slash ? `${want.slice(0, dot)} (${n})${want.slice(dot)}` : `${want} (${n})`; n++;
    }
    return p;
  }

  async function pool(items, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
  }
  async function listFiles() {
    const out = []; truncated = false;
    for await (const f of walk(root)) { if (out.length >= MAX_FILES) { truncated = true; break; } out.push(f); }
    return out;
  }

  // Reads every page. Files whose size and modification time are unchanged are not read again.
  async function load(onProgress) {
    await ensureMeta();
    const byPath = new Map();
    for (const [name, m] of Object.entries(meta)) byPath.set((m.file || pathForName(name)).toLowerCase(), name);
    const found = await listFiles();
    nameOf.clear(); pathOf.clear();
    const next = new Map(), records = new Array(found.length);
    let done = 0;
    await pool(found, async (f, i) => {
      const file = await f.handle.getFile();
      const old = cache.get(f.path);
      const text = old && old.size === file.size && old.lastModified === file.lastModified ? old.text : await file.text();
      next.set(f.path, { size: file.size, lastModified: file.lastModified, text });
      let name = byPath.get(f.path.toLowerCase()) ?? f.path;
      if (pathOf.has(name)) name = f.path;           // two files claiming one name: the second keeps its path as its name
      claim(name, f.path);
      const { file: _f, h, ver, ...extra } = meta[name] || {};
      const stamp = hash(text);
      records[i] = { ...extra, name, text, ver: ver && h === stamp ? ver : stamp };
      if (++done % 50 === 0) await onProgress?.(done);
    });
    cache.clear(); for (const [k, v] of next) cache.set(k, v);
    for (const name of Object.keys(meta)) if (!pathOf.has(name)) delete meta[name];     // entries of files that are gone
    await onProgress?.(records.length);
    return records;
  }

  async function writeFile(path, text) {
    const segs = path.split("/"), file = segs.pop();
    const fh = await (await dirAt(root, segs, true)).getFileHandle(file, { create: true });
    const w = await fh.createWritable(); await w.write(text); await w.close();
    const f = await fh.getFile();
    cache.set(path, { size: f.size, lastModified: f.lastModified, text });
  }
  function noteMeta(rec, path) {
    const { name, text, _meta, ...rest } = rec;
    const extra = {};
    for (const [k, v] of Object.entries(rest)) if (!k.startsWith("_") && v !== undefined && k !== "ver" && k !== "group") extra[k] = v;
    const stamp = hash(text);
    if (rec.ver && rec.ver !== stamp) { extra.ver = rec.ver; extra.h = stamp; }
    if (path !== pathForName(name)) extra.file = path;
    // a page whose name differs from its file path ("guide/intro" is guide/intro.md) must be listed, or it would come back as "guide/intro.md"
    if (Object.keys(extra).length || name !== path) meta[name] = extra; else delete meta[name];
  }
  async function putOne(rec) {
    if (!rec || typeof rec.name !== "string" || typeof rec.text !== "string") throw new Error("A page needs a name and text.");
    await ensureMeta();
    let path = pathOf.get(rec.name);
    if (!path) { path = freePath(rec.name); claim(rec.name, path); }
    await writeFile(path, rec.text);
    noteMeta(rec, path);
  }
  async function put(rec) { await putOne(rec); scheduleMeta(); }
  async function putMany(recs) { await pool(recs, putOne); await writeMetaNow(); }

  async function remove(names) {
    await ensureMeta();
    for (const name of names) {
      const path = release(name);
      delete meta[name];
      if (!path) continue;
      cache.delete(path);
      const segs = path.split("/"), file = segs.pop();
      try {
        await (await dirAt(root, segs, false)).removeEntry(file);
        for (let n = segs.length; n > 0; n--) {              // drop folders that became empty
          try { await (await dirAt(root, segs.slice(0, n - 1), false)).removeEntry(segs[n - 1]); } catch { break; }
        }
      } catch (e) { if (!isMissing(e)) throw e; }
    }
    await writeMetaNow();
  }

  // True when a file was added, removed or changed outside the app (size and modification time only; nothing is read)
  async function hasChanges() {
    const found = await listFiles();
    if (found.length !== cache.size) return true;
    for (const f of found) {
      const old = cache.get(f.path);
      if (!old) return true;
      const file = await f.handle.getFile();
      if (file.size !== old.size || file.lastModified !== old.lastModified) return true;
    }
    return false;
  }

  return { load, put, putMany, remove, hasChanges, get truncated() { return truncated; }, flush: () => writeMetaNow(), root };
}
