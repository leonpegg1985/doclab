import { test } from "node:test";
import assert from "node:assert/strict";
import { tok, hashStr, docVer, chunk, INDEX_VERSION } from "./chunking.js";

test("tok lowercases and keeps words of two or more characters", () => {
  assert.deepEqual(tok("A quick-Brown fox_1 jumps!"), ["quick", "brown", "fox_1", "jumps"]);
  assert.deepEqual(tok(""), []);
});

test("hashStr is stable and includes the length", () => {
  assert.equal(hashStr("abc"), hashStr("abc"));
  assert.notEqual(hashStr("abc"), hashStr("abd"));
  assert.match(hashStr("abc"), /:3$/);
});

test("docVer caches the hash on the document", () => {
  const d = { text: "hello" };
  const v = docVer(d);
  assert.equal(d.ver, v);
  d.text = "changed";
  assert.equal(docVer(d), v);
});

test("chunk splits at headings and records offsets that slice back to the section", () => {
  const doc = { name: "guide", text: "intro line\n# One\nfirst body\n## Two\nsecond body\n" };
  const parts = chunk(doc);
  assert.deepEqual(parts.map(p => p.heading), ["guide", "One", "Two"]);
  assert.equal(doc.text.slice(parts[1].start, parts[1].end).trim(), "# One\nfirst body");
  assert.equal(parts.at(-1).end, doc.text.length);
});

test("chunk splits very long sections and skips blank ones", () => {
  const long = { name: "long", text: Array.from({ length: 60 }, (_, i) => `line ${i} ${"x".repeat(40)}`).join("\n") };
  assert.ok(chunk(long).length > 1);
  assert.deepEqual(chunk({ name: "empty", text: "\n\n  \n" }), []);
});

test("INDEX_VERSION is a positive integer (bump it whenever tok or chunk change)", () => assert.ok(Number.isInteger(INDEX_VERSION) && INDEX_VERSION > 0));
