import { test } from "node:test";
import assert from "node:assert/strict";
import { composePage, dumpFrontMatter, parseFrontMatter } from "./core.js";
import { parseDoc } from "../../app/docs/meta.js";

test("dumpFrontMatter writes a yaml code block with inline lists, and leaves out empty values", () => {
  assert.equal(dumpFrontMatter({ type: "api-method", library: "Day.js", empty: "", none: null, list: [], tags: ["javascript", "dayjs", "api"] }),
    "```yaml\ntype: api-method\nlibrary: Day.js\ntags: [javascript, dayjs, api]\n```\n\n");
  assert.equal(dumpFrontMatter({ a: 1 }, "frontmatter"), "---\na: 1\n---\n\n");
  assert.equal(dumpFrontMatter({}), "");
});

test("values that YAML would misread are quoted", () => {
  const out = dumpFrontMatter({ api: "a: b", title: "true", n: 5, flag: false });
  assert.equal(out, '```yaml\napi: "a: b"\ntitle: "true"\nn: 5\nflag: false\n```\n\n');
});

test("composePage follows the layout of DocLab's API pages", () => {
  const text = composePage({
    title: "Add", text: "Returns a cloned object.", tags: ["javascript", "dayjs", "api"],
    meta: { type: "api-method", library: "Day.js", api: "dayjs().add(amount, unit)", documentation: "https://day.js.org/docs/en/manipulate/add" },
  }, { sourceUrl: "https://github.com/iamkun/dayjs/blob/dev/docs/en/Manipulate.md", label: "iamkun/dayjs" });
  assert.equal(text, "```yaml\ntype: api-method\nlibrary: Day.js\napi: dayjs().add(amount, unit)\ndocumentation: https://day.js.org/docs/en/manipulate/add\ntitle: Add\ntags: [javascript, dayjs, api]\n" +
    "source_url: https://github.com/iamkun/dayjs/blob/dev/docs/en/Manipulate.md\nimported_from: iamkun/dayjs\n```\n\nReturns a cloned object.\n");
});

test("what a processor leaves out is filled in: type, library and documentation", () => {
  const text = composePage({ title: "Guide", text: "Body", tags: [], aliases: [], meta: {} }, { sourceUrl: "https://example.org/a.md", label: "owner/site", library: "site" });
  const { meta } = parseDoc(text);
  assert.deepEqual(meta, { type: "documentation", library: "site", documentation: "https://example.org/a.md", title: "Guide", imported_from: "owner/site" });
});

test("the block is read by DocLab as properties, and by the importer again without being wrapped twice", () => {
  const text = composePage({ title: "T", text: "Body", tags: ["a", "b"], meta: { type: "api-class", library: "L" } }, {});
  const doc = parseDoc(text);
  assert.equal(doc.kind, "codeblock");
  assert.equal(doc.error, null);
  assert.deepEqual(doc.meta.tags, ["a", "b"]);
  const again = parseFrontMatter(text);
  assert.equal(again.had, true);
  assert.deepEqual(again.data, { type: "api-class", library: "L", title: "T", tags: ["a", "b"] });
  assert.equal(again.body.trim(), "Body");
  assert.equal(parseFrontMatter("---\ntitle: X\n---\nBody").data.title, "X");
  assert.equal(parseFrontMatter("No properties").had, false);
});
