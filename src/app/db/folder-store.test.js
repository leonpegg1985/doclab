import { test } from "node:test";
import assert from "node:assert/strict";
import { createFolderStore, pathForName, safeSegment } from "./folder-store.js";

/* A small in-memory stand-in for a FileSystemDirectoryHandle */
let clock = 1;
const err = name => new DOMException(name, name);
class FakeFileHandle {
  kind = "file";
  constructor(name) { this.name = name; this.text = ""; this.lastModified = ++clock; }
  async getFile() { const t = this.text; return { size: new TextEncoder().encode(t).length, lastModified: this.lastModified, text: async () => t }; }
  async createWritable() { let buf = ""; return { write: async s => { buf += s; }, close: async () => { this.text = buf; this.lastModified = ++clock; } }; }
}
class FakeDir {
  kind = "directory";
  constructor(name = "root") { this.name = name; this.children = new Map(); }
  async getDirectoryHandle(n, { create } = {}) {
    const c = this.children.get(n);
    if (c) { if (c.kind !== "directory") throw err("TypeMismatchError"); return c; }
    if (!create) throw err("NotFoundError");
    const d = new FakeDir(n); this.children.set(n, d); return d;
  }
  async getFileHandle(n, { create } = {}) {
    const c = this.children.get(n);
    if (c) { if (c.kind !== "file") throw err("TypeMismatchError"); return c; }
    if (!create) throw err("NotFoundError");
    const f = new FakeFileHandle(n); this.children.set(n, f); return f;
  }
  async removeEntry(n) {
    const c = this.children.get(n);
    if (!c) throw err("NotFoundError");
    if (c.kind === "directory" && c.children.size) throw err("InvalidModificationError");
    this.children.delete(n);
  }
  async *entries() { for (const e of this.children) yield e; }
}
const tree = d => [...d.children].flatMap(([n, c]) => (c.kind === "directory" ? tree(c).map(p => n + "/" + p) : [n])).sort();
const pages = d => tree(d).filter(p => !p.startsWith(".doclab/"));
const read = async (d, path) => { let x = d; for (const s of path.split("/")) x = x.children.get(s); return x.text; };
const put = async (d, path, text) => { const segs = path.split("/"), f = segs.pop(); let x = d; for (const s of segs) x = await x.getDirectoryHandle(s, { create: true }); const fh = await x.getFileHandle(f, { create: true }); fh.text = text; fh.lastModified = ++clock; };
const hash = s => "h" + s.length + ":" + s.slice(0, 3);
const make = (root = new FakeDir()) => ({ root, store: createFolderStore(root, { hash, saveDelay: 5 }) });

test("page names become safe relative file paths", () => {
  assert.equal(pathForName("guide/intro"), "guide/intro.md");
  assert.equal(pathForName("notes.md"), "notes.md");
  assert.equal(pathForName("a/b.txt"), "a/b.txt");
  assert.equal(pathForName("What is C++? <draft>"), "What is C++_ _draft_.md");
  assert.equal(pathForName("../../etc/passwd"), "_/_/etc/passwd.md");
  assert.equal(pathForName("/"), "untitled.md");
  assert.equal(pathForName("Node.js/fs"), "Node.js/fs.md");
});

test("safeSegment handles reserved Windows names, trailing dots and very long names", () => {
  assert.equal(safeSegment("con"), "_con");
  assert.equal(safeSegment("name. "), "name");
  assert.equal(safeSegment(""), "_");
  assert.ok(safeSegment("x".repeat(300) + ".md").length <= 120);
  assert.ok(safeSegment("x".repeat(300) + ".md").endsWith(".md"));
});

test("pages are written as Markdown files and read back with their text", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "guide/intro", text: "# Intro\n" }, { name: "readme.md", text: "hello" }]);
  assert.deepEqual(pages(root), ["guide/intro.md", "readme.md"]);
  assert.equal(await read(root, "guide/intro.md"), "# Intro\n");
  const docs = await createFolderStore(root, { hash }).load();
  assert.deepEqual(docs.map(d => [d.name, d.text]).sort(), [["guide/intro", "# Intro\n"], ["readme.md", "hello"]].sort());
});

test("loading right after a save returns the page under the name it was saved with, before docs.json is on disk", async () => {
  const { store } = make();
  await store.load();
  await store.put({ name: "guide/intro", text: "x" });          // docs.json is written a moment later
  const [d] = await store.load();
  assert.equal(d.name, "guide/intro");
});

test("pages that need a different file name still load under their own name", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "What? <draft>", text: "a" }]);
  const [d] = await createFolderStore(root, { hash }).load();
  assert.equal(d.name, "What? <draft>");
  assert.deepEqual(pages(root), ["What_ _draft_.md"]);
});

test("extra fields live in .doclab/docs.json, not in the Markdown file", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "web/page", text: "body", source: "web", url: "https://x.y", title: "T", _meta: { cached: true }, group: "Web" }]);
  assert.equal(await read(root, "web/page.md"), "body");
  const meta = JSON.parse(await read(root, ".doclab/docs.json"));
  assert.deepEqual(meta.docs["web/page"], { source: "web", url: "https://x.y", title: "T" });
  const [d] = await createFolderStore(root, { hash }).load();
  assert.deepEqual([d.source, d.url, d.title, d._meta, d.group], ["web", "https://x.y", "T", undefined, undefined]);
});

test("a version stamp from an import is kept only while the file is unchanged", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "mdn/a", text: "one", ver: "sha-1" }]);
  assert.equal((await createFolderStore(root, { hash }).load())[0].ver, "sha-1");
  await put(root, "mdn/a.md", "edited elsewhere");
  assert.equal((await createFolderStore(root, { hash }).load())[0].ver, hash("edited elsewhere"));
});

test("docs.json is only needed for names that differ from their file path", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "plain.md", text: "x" }]);
  assert.deepEqual(tree(root), ["plain.md"]);                       // the name is the path: nothing to record, no docs.json
  await store.putMany([{ name: "plain", text: "y" }]);
  assert.deepEqual(Object.keys(JSON.parse(await read(root, ".doclab/docs.json")).docs), ["plain"]);
  assert.deepEqual((await createFolderStore(root, { hash }).load()).map(d => d.name).sort(), ["plain", "plain.md"].sort());
});

test("files added outside the app are loaded under their path, and hidden and ignored folders are skipped", async () => {
  const root = new FakeDir();
  await put(root, "notes/today.md", "# Today");
  await put(root, "old.markdown", "x"); await put(root, "plain.txt", "y"); await put(root, "image.png", "binary");
  await put(root, ".git/config.md", "no"); await put(root, "node_modules/pkg/readme.md", "no");
  const docs = await createFolderStore(root, { hash }).load();
  assert.deepEqual(docs.map(d => d.name).sort(), ["notes/today.md", "old.markdown", "plain.txt"]);
});

test("two names that need the same file name get different files", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "a:b", text: "1" }, { name: "a?b", text: "2" }, { name: "A_B", text: "3" }]);
  assert.equal(tree(root).filter(p => p.endsWith(".md")).length, 3);
  const names = (await createFolderStore(root, { hash }).load()).map(d => d.name).sort();
  assert.deepEqual(names, ["A_B", "a:b", "a?b"]);
});

test("a name and the same name with .md want the same file, so one of them gets another file", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "x", text: "1" }, { name: "x.md", text: "2" }]);
  assert.deepEqual(tree(root).filter(p => p.endsWith(".md")).sort(), ["x (2).md", "x.md"]);
  const docs = await createFolderStore(root, { hash }).load();
  assert.deepEqual(docs.map(d => [d.name, d.text]).sort(), [["x", "1"], ["x.md", "2"]]);      // either way, each name keeps its own text
});

test("saving an existing page overwrites its file", async () => {
  const { root, store } = make();
  await store.put({ name: "a", text: "one" });
  await store.put({ name: "a", text: "two" });
  assert.equal(await read(root, "a.md"), "two");
  assert.deepEqual(tree(root), ["a.md"]);
});

test("removing pages deletes their files and the folders that become empty", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "deep/er/page", text: "x" }, { name: "deep/other", text: "y" }, { name: "top", text: "z" }]);
  await store.remove(["deep/er/page"]);
  assert.deepEqual(pages(root), ["deep/other.md", "top.md"]);
  await store.remove(["deep/other", "top", "never-existed"]);
  assert.deepEqual(pages(root), []);
});

test("removing a page also forgets its extra fields", async () => {
  const { root, store } = make();
  await store.putMany([{ name: "a", text: "x", source: "web" }, { name: "b", text: "y", source: "web" }]);
  await store.remove(["a"]);
  assert.deepEqual(Object.keys(JSON.parse(await read(root, ".doclab/docs.json")).docs), ["b"]);
});

test("a second load reads only the files that changed", async () => {
  const root = new FakeDir();
  await put(root, "a.md", "A"); await put(root, "b.md", "B");
  let reads = 0;
  const real = FakeFileHandle.prototype.getFile;
  FakeFileHandle.prototype.getFile = async function () { const f = await real.call(this); const t = f.text; return { ...f, text: async () => { reads++; return t(); } }; };
  try {
    const store = createFolderStore(root, { hash });
    await store.load();
    assert.equal(reads, 2);
    await store.load();
    assert.equal(reads, 2);                         // nothing changed: no file was read again
    await put(root, "b.md", "B changed");
    const docs = await store.load();
    assert.equal(reads, 3);
    assert.equal(docs.find(d => d.name === "b.md").text, "B changed");
  } finally { FakeFileHandle.prototype.getFile = real; }
});

test("hasChanges notices added, removed and edited files without reading them", async () => {
  const root = new FakeDir();
  await put(root, "a.md", "A");
  const store = createFolderStore(root, { hash });
  await store.load();
  assert.equal(await store.hasChanges(), false);
  await put(root, "a.md", "A2");
  assert.equal(await store.hasChanges(), true);
  await store.load();
  await put(root, "new.md", "N");
  assert.equal(await store.hasChanges(), true);
  await store.load();
  await root.removeEntry("new.md");
  assert.equal(await store.hasChanges(), true);
  await store.load();
  assert.equal(await store.hasChanges(), false);
});

test("a page written by the app is not reported as an outside change", async () => {
  const { store } = make();
  await store.load();
  await store.put({ name: "mine", text: "x" });
  assert.equal(await store.hasChanges(), false);
});

test("a damaged docs.json is ignored: the pages still load", async () => {
  const root = new FakeDir();
  await put(root, "a.md", "A"); await put(root, ".doclab/docs.json", "{not json");
  const docs = await createFolderStore(root, { hash }).load();
  assert.deepEqual(docs.map(d => d.name), ["a.md"]);
});

test("load reports progress and returns an empty list for an empty folder", async () => {
  const empty = await createFolderStore(new FakeDir(), { hash }).load();
  assert.deepEqual(empty, []);
  const root = new FakeDir();
  for (let i = 0; i < 120; i++) await put(root, `p${i}.md`, "x" + i);
  const seen = [];
  const docs = await createFolderStore(root, { hash }).load(n => { seen.push(n); });
  assert.equal(docs.length, 120);
  assert.equal(seen.at(-1), 120);
});

test("a page without a name or text is rejected", async () => {
  const { store } = make();
  await assert.rejects(store.put({ name: "x" }), /needs a name and text/);
  await assert.rejects(store.put({ text: "x" }), /needs a name and text/);
});
