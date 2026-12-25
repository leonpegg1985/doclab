import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDoc, composeDoc, tagsOf, listOf } from "./meta.js";

test("parseDoc reads YAML front matter and returns the body", () => {
  const r = parseDoc("---\ntitle: Hello\ntags: [a, b]\ncount: 3\n---\n# Body\ntext");
  assert.deepEqual(r.meta, { title: "Hello", tags: ["a", "b"], count: 3 });
  assert.equal(r.body, "# Body\ntext");
  assert.equal(r.kind, "frontmatter");
  assert.equal(r.error, null);
});

test("a page without properties has no metadata and an unchanged body", () => {
  const r = parseDoc("# Just text\n");
  assert.equal(r.meta, null);
  assert.equal(r.body, "# Just text\n");
});

test("composeDoc writes front matter that parseDoc reads back", () => {
  const text = composeDoc({ title: "T", tags: ["x", "y"], done: true }, "body");
  const r = parseDoc(text);
  assert.deepEqual(r.meta, { title: "T", tags: ["x", "y"], done: true });
  assert.equal(r.body.trim(), "body");
});

test("composeDoc with no properties returns just the body", () => {
  assert.equal(composeDoc({}, "only body").trim(), "only body");
});

test("listOf accepts arrays and comma separated strings", () => {
  assert.deepEqual(listOf("a, b"), ["a", "b"]);
  assert.deepEqual(listOf(["x"]), ["x"]);
  assert.deepEqual(listOf(undefined), []);
});

test("tagsOf returns the tags property as a list", () => {
  assert.deepEqual(tagsOf({ tags: ["A", "b c"] }), ["A", "b c"]);
  assert.deepEqual(tagsOf({}), []);
});
