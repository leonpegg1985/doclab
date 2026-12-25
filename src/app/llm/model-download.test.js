import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultPrecisions, downloadFiles, groupFiles, listRepoFiles, planDownload, precisionOf } from "./model-download.js";
import { FakeDir, putFile, readFile, treeOf } from "../db/fake-fs.js";

const bytes = (n, v = 3) => new Uint8Array(n).fill(v);
const REPO_FILES = [
  { path: "config.json", size: 10 }, { path: "tokenizer.json", size: 20 }, { path: "generation_config.json", size: 5 },
  { path: "README.md", size: 99 }, { path: ".gitattributes", size: 1 }, { path: "weights.safetensors", size: 500 },
  { path: "onnx/model_q4f16.onnx", size: 100 }, { path: "onnx/model_q4f16.onnx_data", size: 900 },
  { path: "onnx/model_q4.onnx", size: 200 }, { path: "onnx/model.onnx", size: 4000 }, { path: "onnx/model_fp16.onnx", size: 2000 }, { path: "onnx/model_quantized.onnx", size: 1000 },
];

test("precisionOf reads the precision from an ONNX file name, data files included", () => {
  assert.equal(precisionOf("onnx/model_q4f16.onnx"), "q4f16");
  assert.equal(precisionOf("onnx/model_q4f16.onnx_data"), "q4f16");
  assert.equal(precisionOf("onnx/model_q4f16.onnx_data_1"), "q4f16");
  assert.equal(precisionOf("onnx/model_q4.onnx"), "q4");
  assert.equal(precisionOf("onnx/model_quantized.onnx"), "q8");
  assert.equal(precisionOf("onnx/model_fp16.onnx"), "fp16");
  assert.equal(precisionOf("onnx/model.onnx"), "fp32");
  assert.equal(precisionOf("onnx/decoder_model_merged_q4.onnx"), "q4");
  assert.equal(precisionOf("config.json"), null);
});

test("groupFiles separates what every precision needs from the precision-specific files", () => {
  const { shared, variants } = groupFiles(REPO_FILES);
  assert.deepEqual(shared.map(f => f.path), ["config.json", "tokenizer.json", "generation_config.json"]);       // no README, no dot files, no safetensors
  assert.deepEqual([...variants.keys()].sort(), ["fp16", "fp32", "q4", "q4f16", "q8"]);
  assert.deepEqual(variants.get("q4f16"), { files: [REPO_FILES[6], REPO_FILES[7]], bytes: 1000 });
});

test("planDownload takes the shared files plus the chosen precisions", () => {
  const plan = planDownload(REPO_FILES, ["q4f16", "q4"]);
  assert.deepEqual(plan.files.map(f => f.path), ["config.json", "tokenizer.json", "generation_config.json", "onnx/model_q4f16.onnx", "onnx/model_q4f16.onnx_data", "onnx/model_q4.onnx"]);
  assert.equal(plan.bytes, 10 + 20 + 5 + 100 + 900 + 200);
  assert.equal(planDownload(REPO_FILES, []).files.length, 3);
});

test("the Precision setting decides what is ticked by default", () => {
  assert.deepEqual(defaultPrecisions("auto"), ["q4f16", "q4"]);
  assert.deepEqual(defaultPrecisions("q8"), ["q8"]);
});

test("listRepoFiles reads files from the Hub tree API, follows pages, and explains 404", async () => {
  const pages = {
    "https://huggingface.co/api/models/o/r/tree/main?recursive=true": { body: [{ type: "file", path: "a.json", size: 5 }, { type: "directory", path: "onnx" }], link: '<https://huggingface.co/page2>; rel="next"' },
    "https://huggingface.co/page2": { body: [{ type: "file", path: "onnx/m.onnx", size: 1, lfs: { size: 4096 } }] },
  };
  const fetchFn = async url => pages[url] ? new Response(JSON.stringify(pages[url].body), { headers: pages[url].link ? { link: pages[url].link } : {} }) : new Response("", { status: 404 });
  assert.deepEqual(await listRepoFiles("o/r", fetchFn), [{ path: "a.json", size: 5 }, { path: "onnx/m.onnx", size: 4096 }]);
  await assert.rejects(listRepoFiles("o/missing", fetchFn), /was not found/);
  await assert.rejects(listRepoFiles("not a model", fetchFn), /not a Hugging Face model id/);
});

const server = (files, log = []) => async (url, { signal } = {}) => {
  log.push(url);
  const m = /^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/main\/(.+)$/.exec(url);
  const f = m && files[decodeURIComponent(m[2])];
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  return f ? new Response(f, { headers: { "content-length": String(f.length) } }) : new Response("nope", { status: 404 });
};

test("downloadFiles writes every file under owner/repo and reports progress", async () => {
  const root = new FakeDir(), log = [], events = [];
  const data = { "config.json": bytes(10), "onnx/model_q4.onnx": bytes(200, 9) };
  const r = await downloadFiles({ root, id: "o/r", files: [{ path: "config.json", size: 10 }, { path: "onnx/model_q4.onnx", size: 200 }], fetchFn: server(data, log), onProgress: e => events.push(e) });
  assert.deepEqual(r, { downloaded: 2, skipped: 0, bytes: 210 });
  assert.deepEqual(treeOf(root), ["o/r/config.json", "o/r/onnx/model_q4.onnx"]);
  assert.deepEqual(new Uint8Array(await (await readFile(root, "o/r/onnx/model_q4.onnx")).arrayBuffer()), bytes(200, 9));
  assert.deepEqual(events.filter(e => e.file === "config.json").map(e => e.status), ["initiate", "progress", "done"]);
  assert.deepEqual(events.findLast(e => e.status === "progress"), { status: "progress", file: "onnx/model_q4.onnx", loaded: 200, total: 200 });
});

test("files that are already complete are skipped, a wrong size is downloaded again", async () => {
  const root = new FakeDir(), log = [];
  await putFile(root, "o/r/config.json", bytes(10)); await putFile(root, "o/r/tokenizer.json", bytes(3));
  const data = { "config.json": bytes(10), "tokenizer.json": bytes(20, 5) };
  const r = await downloadFiles({ root, id: "o/r", files: [{ path: "config.json", size: 10 }, { path: "tokenizer.json", size: 20 }], fetchFn: server(data, log) });
  assert.deepEqual(r, { downloaded: 1, skipped: 1, bytes: 20 });
  assert.equal(log.length, 1);
  assert.equal((await readFile(root, "o/r/tokenizer.json")).size, 20);
});

test("a download that ends early is an error and leaves no file", async () => {
  const root = new FakeDir();
  const short = async () => new Response(bytes(50), { headers: { "content-length": "50" } });
  await assert.rejects(downloadFiles({ root, id: "o/r", files: [{ path: "onnx/m.onnx", size: 100 }], fetchFn: short }), /Incomplete download/);
  assert.deepEqual(treeOf(root), []);
});

test("an HTTP error names the file; cancelling stops before the next file", async () => {
  const root = new FakeDir();
  await assert.rejects(downloadFiles({ root, id: "o/r", files: [{ path: "gone.bin", size: 5 }], fetchFn: server({}) }), /gone\.bin: Hugging Face answered 404/);
  const ctl = new AbortController(), log = [];
  const data = { "a.bin": bytes(5), "b.bin": bytes(5) };
  await assert.rejects(downloadFiles({ root, id: "o/x", files: [{ path: "a.bin", size: 5 }, { path: "b.bin", size: 5 }], fetchFn: server(data, log), signal: ctl.signal, onProgress: e => { if (e.status === "done") ctl.abort(); } }), /cancelled/);
  assert.equal(log.length, 1);
  assert.deepEqual(treeOf(root), ["o/x/a.bin"]);
});

test("file names with spaces or unusual characters are encoded in the URL", async () => {
  const root = new FakeDir(), log = [];
  await downloadFiles({ root, id: "o/r", files: [{ path: "dir/my file#1.json", size: 2 }], fetchFn: async url => { log.push(url); return new Response(bytes(2)); } });
  assert.equal(log[0], "https://huggingface.co/o/r/resolve/main/dir/my%20file%231.json");
});
