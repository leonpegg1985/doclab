import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtSize, buildTrie, childrenOf, descendants, markMatches, segsOfKey, cacheSegs, previewJson, estimateBytes, hexDump, isTextual } from "./explorer.js";

const trie = () => buildTrie([
  { segs: ["a", "b", "c.md"], ref: 1 }, { segs: ["a", "b", "d.md"], ref: 2 }, { segs: ["a", "e.md"], ref: 3 }, { segs: ["z.md"], ref: 4 },
]);

test("fmtSize shows bytes, KB and MB", () => {
  assert.equal(fmtSize(0), "0 B");
  assert.equal(fmtSize(2048), "2.0 KB");
  assert.equal(fmtSize(5 * 1024 * 1024), "5.0 MB");
});

test("buildTrie counts the records below each node", () => {
  const t = trie();
  assert.equal(t.count, 4);
  assert.deepEqual([...t.children.keys()], ["a", "z.md"]);
  assert.equal(t.children.get("a").count, 3);
  assert.deepEqual(t.children.get("a").children.get("b").segs, ["a", "b"]);
});

test("childrenOf lists folders before files, then by natural order", () => {
  const t = buildTrie([{ segs: ["f", "x10"], ref: 1 }, { segs: ["f", "x9"], ref: 2 }, { segs: ["f", "dir", "y"], ref: 3 }]);
  assert.deepEqual(childrenOf(t.children.get("f")).map(c => c.label), ["dir", "x9", "x10"]);
});

test("descendants returns every record below a node", () => {
  assert.deepEqual(descendants(trie().children.get("a")).sort(), [1, 2, 3]);
});

test("markMatches flags nodes whose name matches and their ancestors", () => {
  const t = trie();
  markMatches(t, "C.MD");
  const a = t.children.get("a"), b = a.children.get("b");
  assert.equal(b.children.get("c.md").hit, true);
  assert.equal(b.children.get("d.md").hit, false);
  assert.equal(b.sub, true);
  assert.equal(a.sub, true);
  assert.equal(t.children.get("z.md").hit, false);
  markMatches(t, "");
  assert.equal(b.children.get("c.md").hit, false);
});

test("segsOfKey and cacheSegs split keys and URLs into tree levels", () => {
  assert.deepEqual(segsOfKey("a/b/c"), ["a", "b", "c"]);
  assert.deepEqual(segsOfKey(""), [""]);
  assert.deepEqual(cacheSegs("https://x.y/a/b.js?x=1", "https://x.y"), ["x.y", "a", "b.js?x=1"]);
  assert.deepEqual(cacheSegs("not a url", "o"), ["not a url"]);
});

test("previewJson pretty-prints and truncates; estimateBytes sizes values", () => {
  assert.equal(previewJson({ a: [1, 2, 3] }).truncated, false);
  const big = previewJson("x".repeat(100), 10);
  assert.equal(big.truncated, true);
  assert.ok(big.total >= 100);
  assert.equal(estimateBytes(null), 0);
  assert.ok(estimateBytes({ a: "hello", b: [1, 2] }) > 0);
});

test("hexDump shows offsets, hex and printable characters", () => {
  assert.equal(hexDump(new Uint8Array([72, 105, 0, 255])), "000000  48 69 00 ff                                      Hi..");
});

test("isTextual decides by content type or file name", () => {
  assert.equal(isTextual("text/plain", ""), true);
  assert.equal(isTextual("", "a.json"), true);
  assert.equal(isTextual("image/png", "a.png"), false);
});
