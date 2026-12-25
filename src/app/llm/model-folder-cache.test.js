import { test } from "node:test";
import assert from "node:assert/strict";
import { createModelFolderCache, folderHasModel, listModelFolder, locate, sizeInFolder, writeFileFromStream } from "./model-folder-cache.js";
import { FakeDir, putFile, readFile, treeOf } from "../db/fake-fs.js";

const URL = (repo, path, rev = "main") => `https://huggingface.co/${repo}/resolve/${rev}/${path}`;
const bytes = (n, v = 7) => new Uint8Array(n).fill(v);
const body = (...chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } });

test("locate maps a Hugging Face file URL to folder segments, and ignores anything else", () => {
  assert.deepEqual(locate(URL("LiquidAI/LFM2.5-1.2B-ONNX", "onnx/model_q4.onnx")).segs, ["LiquidAI", "LFM2.5-1.2B-ONNX", "onnx", "model_q4.onnx"]);
  assert.equal(locate("https://example.com/model.onnx"), null);
  assert.equal(locate(URL("a/b", "../../x")), null);
  assert.equal(locate({ url: URL("a/b", "config.json") }).repo, "a/b");
});

test("put stores a response as a file under owner/repo and match returns the same bytes", async () => {
  const root = new FakeDir(), cache = createModelFolderCache(root);
  await cache.put(URL("o/r", "onnx/model.onnx"), new Response(bytes(1000), { headers: { "content-length": "1000" } }));
  assert.deepEqual(treeOf(root), ["o/r/onnx/model.onnx"]);
  const hit = await cache.match(URL("o/r", "onnx/model.onnx"));
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get("content-length"), "1000");
  assert.deepEqual(new Uint8Array(await hit.arrayBuffer()), bytes(1000));
});

test("match returns undefined for a missing file, a missing folder or a URL that is not a model file", async () => {
  const root = new FakeDir(), cache = createModelFolderCache(root);
  await putFile(root, "o/r/config.json", "{}");
  assert.equal(await cache.match(URL("o/r", "tokenizer.json")), undefined);
  assert.equal(await cache.match(URL("x/y", "config.json")), undefined);
  assert.equal(await cache.match("https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/ort.wasm"), undefined);
  assert.equal(await cache.match("/models/o/r/config.json"), undefined);
  assert.ok(await cache.match(URL("o/r", "config.json", "abc123")));            // the revision does not change the location
});

test("put ignores URLs that are not model files", async () => {
  const root = new FakeDir();
  await createModelFolderCache(root).put("https://example.com/a.wasm", new Response(bytes(10)));
  assert.deepEqual(treeOf(root), []);
});

test("put reports progress while streaming", async () => {
  const root = new FakeDir(), seen = [];
  const res = new Response(body(bytes(400), bytes(600)), { headers: { "content-length": "1000" } });
  await createModelFolderCache(root).put(URL("o/r", "a.bin"), res, p => seen.push([p.loaded, p.total]));
  assert.deepEqual(seen, [[400, 1000], [1000, 1000]]);
});

test("a body that is shorter than content-length leaves no file behind, not even an empty one", async () => {
  const root = new FakeDir(), cache = createModelFolderCache(root);
  await assert.rejects(cache.put(URL("o/r", "a.bin"), new Response(body(bytes(10)), { headers: { "content-length": "1000" } })), /Incomplete download/);
  assert.equal(await cache.match(URL("o/r", "a.bin")), undefined);
  assert.deepEqual(treeOf(root), []);                          // the empty file created by opening it was removed
});

test("an empty file in the folder counts as missing", async () => {
  const root = new FakeDir();
  await putFile(root, "o/r/a.bin", new Uint8Array(0));
  assert.equal(await createModelFolderCache(root).match(URL("o/r", "a.bin")), undefined);
});

test("a body that fails halfway leaves the old file untouched", async () => {
  const root = new FakeDir(), cache = createModelFolderCache(root);
  await putFile(root, "o/r/a.bin", bytes(5, 1));
  const broken = new ReadableStream({ start(c) { c.enqueue(bytes(10)); c.error(new Error("network lost")); } });
  await assert.rejects(cache.put(URL("o/r", "a.bin"), new Response(broken)), /network lost/);
  assert.deepEqual(new Uint8Array(await (await readFile(root, "o/r/a.bin")).arrayBuffer()), bytes(5, 1));
});

test("writeFileFromStream stops when the signal is aborted and keeps no file", async () => {
  const root = new FakeDir(), ctl = new AbortController();
  ctl.abort();
  await assert.rejects(writeFileFromStream(root, ["d", "f"], body(bytes(10)), { signal: ctl.signal }), /cancelled/);
  assert.deepEqual(treeOf(root.children.get("d") ?? new FakeDir()), []);
});

test("sizeInFolder, folderHasModel and listModelFolder describe what is stored", async () => {
  const root = new FakeDir();
  await putFile(root, "o/full/config.json", "{}"); await putFile(root, "o/full/onnx/model_q4.onnx", bytes(300)); await putFile(root, "o/full/onnx/model_q4.onnx_data", bytes(200));
  await putFile(root, "o/partial/config.json", "{}"); await putFile(root, "o/partial/onnx/model.onnx.crswap", bytes(9));
  await putFile(root, ".hidden/x/y.txt", "no");
  assert.equal(await sizeInFolder(root, "o/full", "onnx/model_q4.onnx"), 300);
  assert.equal(await sizeInFolder(root, "o/full", "nope.bin"), -1);
  assert.equal(await folderHasModel(root, "o/full"), true);
  assert.equal(await folderHasModel(root, "o/partial"), false);
  assert.equal(await folderHasModel(root, "o/none"), false);
  const list = await listModelFolder(root);
  assert.deepEqual([...list.keys()].sort(), ["o/full", "o/partial"]);
  assert.deepEqual(list.get("o/full"), { files: 3, bytes: 502, onnx: true, config: true });
  assert.deepEqual(list.get("o/partial"), { files: 1, bytes: 2, onnx: false, config: true });
});
