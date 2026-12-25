// The processors run through the importer's own pipeline with a stand-in source, and what they save starts with the yaml properties block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createImporter } from "../doclab-importer/api.js";
import { registerMdnDocs } from "./index.js";
import { activate as activateNode } from "../doclab-nodejs-docs/index.js";
import { activate as activateDocusaurus } from "../doclab-docusaurus-docs/index.js";
import { parseDoc } from "../../app/docs/meta.js";

function fakeSource(repo, files) {
  return {
    id: "fake", label: "Fake",
    describe: () => ({ label: repo, repo, web: { blob: p => `https://github.com/${repo}/blob/main/${p}`, raw: p => `https://raw.githubusercontent.com/${repo}/main/${p}` } }),
    list: async () => ({ files: Object.keys(files).map(path => ({ path, size: files[path].length })), root: "" }),
    read: async (cfg, f) => files[f.path],
  };
}
const store = saved => ({ existing: async () => new Map(), owned: async () => [], saveMany: async recs => { saved.push(...recs); }, remove: async () => {} });

async function run(importer, repo, files, processor) {
  const saved = [];
  importer.scope("test").registerSource(fakeSource(repo, files));
  await importer.run({ sourceId: "fake", processors: [processor], store: store(saved), importId: "t" });
  return saved.map(r => ({ rec: r, doc: parseDoc(r.text) }));
}

test("MDN pages get type, library, api, documentation and tags", async () => {
  const importer = createImporter();
  registerMdnDocs(importer.scope("mdn"));
  const raw = "---\ntitle: Array.from()\nslug: Web/JavaScript/Reference/Global_Objects/Array/from\npage-type: javascript-static-method\n---\n\nCreates an array.\n\n## Syntax\n\n```js\nArray.from(arrayLike)\n```\n";
  const [page] = await run(importer, "mdn/content", { "files/en-us/web/javascript/reference/global_objects/array/from/index.md": raw }, "mdn");
  assert.equal(page.doc.kind, "codeblock");
  assert.equal(page.doc.error, null);
  assert.deepEqual(page.doc.meta, {
    type: "api-method", library: "JavaScript", api: "Array.from(arrayLike)",
    documentation: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/from",
    title: "Array.from()", tags: ["javascript", "mdn", "api", "javascript-static-method"], page_type: "javascript-static-method",
    slug: "Web/JavaScript/Reference/Global_Objects/Array/from", source_url: "https://github.com/mdn/content/blob/main/files/en-us/web/javascript/reference/global_objects/array/from/index.md", imported_from: "mdn/content",
  });
  assert.match(page.doc.body, /^# Array\.from\(\)/);
  assert.match(page.rec.text, /^```yaml\ntype: api-method\nlibrary: JavaScript\napi: Array\.from\(arrayLike\)\n/);
});

test("Node.js pages get the properties too", async () => {
  const importer = createImporter();
  globalThis.DocLabImporter = importer;
  activateNode({ id: "doclab-nodejs-docs", on() {} });
  const raw = "# File system\n\n<!--introduced_in=v0.10.0-->\n<!--type=module-->\n<!-- source_link=lib/fs.js -->\n\nThe `node:fs` module.\n";
  const [page] = await run(importer, "nodejs/node", { "doc/api/fs.md": raw }, "nodejs");
  delete globalThis.DocLabImporter;
  assert.equal(page.doc.kind, "codeblock");
  assert.equal(page.doc.meta.type, "api-module");
  assert.equal(page.doc.meta.library, "Node.js");
  assert.equal(page.doc.meta.api, "require('node:fs')");
  assert.equal(page.doc.meta.documentation, "https://nodejs.org/api/fs.html");
  assert.deepEqual(page.doc.meta.tags, ["javascript", "nodejs", "api", "module"]);
  assert.equal(page.doc.meta.introduced_in, "v0.10.0");
});

test("Docusaurus pages are documentation of the repository's library, linking to their source", async () => {
  const importer = createImporter();
  globalThis.DocLabImporter = importer;
  activateDocusaurus({ id: "doclab-docusaurus-docs", on() {} });
  const [page] = await run(importer, "facebook/docusaurus", { "website/docs/intro.mdx": "---\ntitle: Introduction\ntags: [start]\n---\n\n# Intro\n\n:::tip\nHello\n:::\n" }, "docusaurus");
  delete globalThis.DocLabImporter;
  assert.equal(page.doc.kind, "codeblock");
  assert.deepEqual(page.doc.meta, {
    type: "documentation", library: "docusaurus", documentation: "https://github.com/facebook/docusaurus/blob/main/website/docs/intro.mdx",
    title: "Introduction", tags: ["docusaurus", "start"], imported_from: "facebook/docusaurus",
  });
  assert.match(page.doc.body, /> \*\*Tip\*\*/);
});
