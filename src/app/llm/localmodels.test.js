import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BASE, resolveBase, parseHfUrl, crc32Update, fmtSize } from "./localmodels.js";

test("the base folder is resolved against the page and always ends in a slash", () => {
  assert.equal(DEFAULT_BASE, "models/");
  assert.equal(resolveBase("models/", "http://localhost:8080/app/index.html"), "http://localhost:8080/app/models/");
  assert.equal(resolveBase("https://x/m", "http://h/"), "https://x/m/");
  assert.equal(resolveBase("", "http://h/p/"), "http://h/p/models/");
});

test("Hugging Face file URLs give the repository and the file path", () => {
  assert.deepEqual(parseHfUrl("https://huggingface.co/LiquidAI/LFM2.5-230M-ONNX/resolve/main/onnx/model.onnx"), { repo: "LiquidAI/LFM2.5-230M-ONNX", path: "onnx/model.onnx" });
  assert.equal(parseHfUrl("https://example.com/x"), null);
});

test("crc32Update is incremental", () => {
  const all = crc32Update(0, new TextEncoder().encode("hello world"));
  const part = crc32Update(crc32Update(0, new TextEncoder().encode("hello ")), new TextEncoder().encode("world"));
  assert.equal(part, all);
});

test("fmtSize", () => assert.equal(fmtSize(1536), "1.5 KB"));
