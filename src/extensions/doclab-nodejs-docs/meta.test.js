import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeMeta } from "./meta.js";

test("a module page is an api-module with its require call", () => {
  assert.deepEqual(nodeMeta({ mod: "fs", title: "File system", type: "module", sourceLink: "lib/fs.js" }), {
    type: "api-module", library: "Node.js", api: "require('node:fs')", documentation: "https://nodejs.org/api/fs.html", tags: ["javascript", "nodejs", "api", "module"],
  });
});

test("a page whose source is lib/<name>.js is a module even without a type comment", () => {
  const m = nodeMeta({ mod: "path", title: "Path", sourceLink: "lib/path.js" });
  assert.equal(m.type, "api-module");
  assert.deepEqual(m.tags, ["javascript", "nodejs", "api", "module"]);
});

test("globals and classes are api pages; guides are documentation without an api", () => {
  assert.equal(nodeMeta({ mod: "globals", title: "Global objects", type: "global" }).type, "api-global");
  assert.equal(nodeMeta({ mod: "globals", title: "Global objects", type: "global" }).api, "Global objects");
  assert.equal(nodeMeta({ mod: "buffer", title: "Buffer", type: "class" }).type, "api-class");
  const guide = nodeMeta({ mod: "errors", title: "Errors", type: "misc" });
  assert.deepEqual(guide, { type: "documentation", library: "Node.js", documentation: "https://nodejs.org/api/errors.html", tags: ["javascript", "nodejs", "misc"] });
});
