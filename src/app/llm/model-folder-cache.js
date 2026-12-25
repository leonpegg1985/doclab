// Model files in a folder on the user's disk (a FileSystemDirectoryHandle). No DOM, so it also runs in the inference worker.
// Layout: <owner>/<repository>/<file path>, the same as the Hugging Face repository and the ./models/ folder or ZIP export,
// so an existing models folder can be chosen as it is.
//
// createModelFolderCache() has the match() and put() that Transformers.js expects of env.customCache: while the cache is set,
// files that are in the folder are read from it, and files that had to be downloaded are written to it instead of the browser cache.
import { safeSegment } from "../db/folder-store.js";
import { parseHfUrl } from "./localmodels.js";

const SKIP = /(^|\/)(\.[^/]*|[^/]*\.crswap)$/;      // hidden files and the browser's temporary files for a write in progress

// "https://huggingface.co/owner/repo/resolve/main/onnx/model.onnx" -> { repo, path, segs }, or null for any other URL
export function locate(key) {
  const p = parseHfUrl(String(key?.url ?? key));
  return p ? { ...p, segs: [...p.repo.split("/"), ...p.path.split("/")].map(safeSegment) } : null;
}
async function dirAt(root, segs, create) {
  let d = root;
  for (const s of segs) d = await d.getDirectoryHandle(s, { create });
  return d;
}
const isMissing = e => e?.name === "NotFoundError" || e?.name === "TypeMismatchError";

// Copies a body stream into a writable file stream. The file only appears once everything arrived, so an interrupted download leaves nothing behind.
// total: the size the file must have (when known); a different byte count is an error and the file is not kept.
export async function writeStream(body, writable, { total = 0, onProgress, signal } = {}) {
  let loaded = 0;
  const reader = body?.getReader();
  try {
    while (reader) {
      if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      await writable.write(value);
      loaded += value.byteLength;
      onProgress?.({ progress: total ? Math.min(100, (100 * loaded) / total) : 0, loaded, total: total || loaded });
    }
    if (total && loaded !== total) throw new Error(`Incomplete download: ${loaded} of ${total} bytes`);
    await writable.close();
  } catch (e) {
    reader?.cancel().catch(() => {});
    await writable.abort().catch(() => {});
    throw e;
  }
  return loaded;
}

// Writes a stream to <root>/<segs>. A file is created the moment it is opened, so when the write fails the empty file that was created is removed again.
export async function writeFileFromStream(root, segs, body, opts = {}) {
  const dirSegs = segs.slice(0, -1), name = segs.at(-1), dir = await dirAt(root, dirSegs, true);
  const existed = await dir.getFileHandle(name).then(() => true, () => false);
  const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try { return await writeStream(body, writable, opts); }
  catch (e) { if (!existed) await dir.removeEntry(name).catch(() => {}); throw e; }
}

export function createModelFolderCache(root) {
  async function fileFor(loc, create) {
    const segs = [...loc.segs], name = segs.pop();
    return (await dirAt(root, segs, create)).getFileHandle(name, { create });
  }
  return {
    root,
    async match(key) {
      const loc = locate(key);
      if (!loc) return undefined;
      try {
        const file = await (await fileFor(loc, false)).getFile();
        if (!file.size) return undefined;                 // an empty file is what an interrupted download looks like
        return new Response(file, { status: 200, headers: { "content-length": String(file.size), "content-type": file.type || "application/octet-stream" } });
      } catch (e) { if (isMissing(e)) return undefined; throw e; }
    },
    // response: a Response whose body is the file; progress: optional ({ progress, loaded, total }) callback
    async put(key, response, progress) {
      const loc = locate(key);
      if (!loc) return;
      const total = Number(response.headers?.get("content-length")) || 0;
      await writeFileFromStream(root, loc.segs, response.body, { total, onProgress: progress });
    },
  };
}

// The size of a file in the folder, or -1 when it isn't there
export async function sizeInFolder(root, repo, path) {
  try {
    const loc = { segs: [...repo.split("/"), ...path.split("/")].map(safeSegment) }, name = loc.segs.pop();
    return (await (await (await dirAt(root, loc.segs, false)).getFileHandle(name)).getFile()).size;
  } catch (e) { if (isMissing(e)) return -1; throw e; }
}

async function* walk(dir, prefix = "") {
  for await (const [name, h] of dir.entries()) {
    const path = prefix + name;
    if (SKIP.test(path)) continue;
    if (h.kind === "directory") yield* walk(h, path + "/");
    else yield { path, handle: h };
  }
}
// Every <owner>/<repository> in the folder: Map(repo -> { files, bytes, onnx, config })
export async function listModelFolder(root) {
  const out = new Map();
  for await (const [owner, o] of root.entries()) {
    if (o.kind !== "directory" || owner.startsWith(".")) continue;
    for await (const [name, r] of o.entries()) {
      if (r.kind !== "directory" || name.startsWith(".")) continue;
      const info = { files: 0, bytes: 0, onnx: false, config: false };
      for await (const f of walk(r)) {
        info.files++; info.bytes += (await f.handle.getFile()).size;
        if (/\.onnx(_data(_\d+)?)?$/.test(f.path)) info.onnx = true;
        if (f.path === "config.json") info.config = true;
      }
      if (info.files) out.set(`${owner}/${name}`, info);
    }
  }
  return out;
}
// Is a usable copy of this model in the folder? (config and at least one ONNX file)
export async function folderHasModel(root, repo) {
  try {
    const [owner, name] = repo.split("/").map(safeSegment);
    const dir = await dirAt(root, [owner, name], false);
    let config = false, onnx = false;
    for await (const f of walk(dir)) {
      if (f.path === "config.json") config = true;
      if (/\.onnx(_data(_\d+)?)?$/.test(f.path)) onnx = true;
      if (config && onnx) return true;
    }
    return false;
  } catch (e) { if (isMissing(e)) return false; throw e; }
}
