import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtBytes, classify, summarize, sumMap, cacheVersion, SETTINGS_KEYS } from "./storage.js";

const ORIGIN = "https://docs.example";

test("fmtBytes picks a sensible unit and handles bad input", () => {
  assert.equal(fmtBytes(0), "0 B");
  assert.equal(fmtBytes(1536), "1.5 KB");
  assert.equal(fmtBytes(250 * 1024 * 1024), "250 MB");
  assert.equal(fmtBytes(-1), "–");
  assert.equal(fmtBytes(NaN), "–");
});

test("classify sorts cached URLs into app, libs, models, extensions and other", () => {
  assert.deepEqual(classify("transformers-cache", "https://huggingface.co/LiquidAI/LFM2.5/resolve/main/x.onnx", ORIGIN), { group: "models", key: "LiquidAI/LFM2.5" });
  assert.deepEqual(classify("ext-files", `${ORIGIN}/ext/my-ext-r3/index.js`, ORIGIN), { group: "ext", key: "my-ext" });
  assert.deepEqual(classify("vendor-cache", "https://cdn.jsdelivr.net/x.js", ORIGIN), { group: "libs", key: "libs" });
  assert.deepEqual(classify("doclab-v28", `${ORIGIN}/main.js`, ORIGIN), { group: "app", key: "app" });
  assert.deepEqual(classify("doclab-v28", "https://cdn.jsdelivr.net/x.js", ORIGIN), { group: "libs", key: "libs" });
  assert.deepEqual(classify("something", "https://x.y/z", ORIGIN), { group: "other", key: "something" });
});

test("summarize totals bytes per group and counts entries of unknown size", () => {
  const s = summarize([
    { cache: "doclab-v28", url: `${ORIGIN}/a.js`, bytes: 100 },
    { cache: "doclab-v28", url: `${ORIGIN}/b.js`, bytes: 50 },
    { cache: "transformers-cache", url: "https://hf.co/o/r/resolve/main/m.onnx", bytes: 1000 },
    { cache: "ext-files", url: `${ORIGIN}/ext/e-r1/i.js`, bytes: null },
  ], ORIGIN);
  assert.deepEqual(s.groups.app, { count: 2, bytes: 150 });
  assert.deepEqual(s.groups.models.get("o/r"), { count: 1, bytes: 1000 });
  assert.equal(s.total, 1150);
  assert.equal(s.unknown, 1);
  assert.deepEqual(sumMap(s.groups.models), { count: 1, bytes: 1000 });
});

test("cacheVersion finds the newest app cache", () => {
  assert.equal(cacheVersion(["doclab-v9", "doclab-v28", "other", "doclab-v10"]), "doclab-v28");
  assert.equal(cacheVersion(["x"]), null);
});

test("preference keys do not include data stores", () => {
  assert.ok(SETTINGS_KEYS.includes("models"));
  assert.ok(!SETTINGS_KEYS.includes("chatId"));
});
