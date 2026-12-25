// An in-memory stand-in for a FileSystemDirectoryHandle, used by unit tests (it is not part of the app).
// Like the real thing, a writable stream keeps its data aside and only replaces the file when it is closed; abort() discards it.
let clock = 1;
const fail = name => new DOMException(name, name);

/** A file in a `FakeDir`: bytes and a modification time that grows with every write. Writing goes through a stream that only replaces the contents when it is closed, as a real file does. */
export class FakeFileHandle {
  kind = "file";
  constructor(name) { this.name = name; this.bytes = new Uint8Array(0); this.lastModified = ++clock; }
  async getFile() { return new File([this.bytes], this.name, { lastModified: this.lastModified }); }
  async createWritable() {
    const parts = [];
    const sink = new WritableStream({
      write: chunk => { parts.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk)); },
      close: () => {
        const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        for (const p of parts) { out.set(p, at); at += p.length; }
        this.bytes = out; this.lastModified = ++clock;
      },
    });
    sink.write = async chunk => { const w = sink.getWriter(); try { await w.write(chunk); } finally { w.releaseLock(); } };
    return sink;
  }
}

/** An in-memory folder with the methods of `FileSystemDirectoryHandle` that the app uses (`getDirectoryHandle`, `getFileHandle`, `removeEntry`, `entries`), failing with the same error names. */
export class FakeDir {
  kind = "directory";
  constructor(name = "root") { this.name = name; this.children = new Map(); }
  async getDirectoryHandle(name, { create } = {}) {
    const c = this.children.get(name);
    if (c) { if (c.kind !== "directory") throw fail("TypeMismatchError"); return c; }
    if (!create) throw fail("NotFoundError");
    const d = new FakeDir(name); this.children.set(name, d); return d;
  }
  async getFileHandle(name, { create } = {}) {
    const c = this.children.get(name);
    if (c) { if (c.kind !== "file") throw fail("TypeMismatchError"); return c; }
    if (!create) throw fail("NotFoundError");
    const f = new FakeFileHandle(name); this.children.set(name, f); return f;
  }
  async removeEntry(name) {
    const c = this.children.get(name);
    if (!c) throw fail("NotFoundError");
    if (c.kind === "directory" && c.children.size) throw fail("InvalidModificationError");
    this.children.delete(name);
  }
  async *entries() { for (const e of this.children) yield e; }
}

// helpers for tests
/**
 * Test helper: writes a file, making the folders on the way.
 * @param {FakeDir} root
 * @param {string} path For example `"guide/intro.md"`.
 * @param {string | Uint8Array} data
 */
export async function putFile(root, path, data) {
  const segs = path.split("/"), name = segs.pop();
  let d = root;
  for (const s of segs) d = await d.getDirectoryHandle(s, { create: true });
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(data); await w.close();
}
/** Test helper: the `File` at a path (rejects when it does not exist). */
export async function readFile(root, path) {
  let d = root;
  const segs = path.split("/"), name = segs.pop();
  for (const s of segs) d = await d.getDirectoryHandle(s);
  return (await d.getFileHandle(name)).getFile();
}
/** Test helper: the paths of all files under a folder, sorted, as a list of `"dir/file"` strings. */
export const treeOf = d => [...d.children].flatMap(([n, c]) => (c.kind === "directory" ? treeOf(c).map(p => n + "/" + p) : [n])).sort();
