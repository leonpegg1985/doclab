import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STATIC_SHELL, shellFor, injectShell, doclabServiceWorker } from "./vite-service-worker.js";

test("the cache list always has the page and static files, then the bundle files without duplicates, maps or the worker's own scripts", () => {
  const shell = shellFor(["index.html", "assets/index-abc.js", "assets/index-abc.js.map", "assets/worker-def.js", "sw.js", "sw/vendor.js", "assets/index-abc.js"]);
  assert.deepEqual(shell, [...STATIC_SHELL, "./assets/index-abc.js", "./assets/worker-def.js"]);
});

test("injectShell replaces only the SHELL list", () => {
  const src = 'importScripts("./sw/vendor.js");\nconst VERSION = "doclab-v1";\nconst SHELL = [\n  "./",\n];\nself.x = 1;';
  const out = injectShell(src, ["./", "./a.js"]);
  assert.match(out, /const SHELL = \[\n  "\.\/",\n  "\.\/a\.js"\n\];/);
  assert.match(out, /^importScripts/);
  assert.match(out, /const VERSION = "doclab-v1";/);
  assert.match(out, /self\.x = 1;$/);
});

test("injectShell refuses a service worker without a SHELL list", () => {
  assert.throws(() => injectShell("const x = 1;", []), /no `const SHELL/);
});

test("the plugin emits sw.js with the bundle's files plus the helper scripts", () => {
  const root = mkdtempSync(join(tmpdir(), "doclab-sw-"));
  mkdirSync(join(root, "sw"));
  writeFileSync(join(root, "sw.js"), 'const SHELL = ["./"];');
  writeFileSync(join(root, "sw/vendor.js"), "// vendor");
  writeFileSync(join(root, "sw/models.js"), "// models");
  const emitted = [];
  const plugin = doclabServiceWorker({ appRoot: root });
  plugin.generateBundle.call({ emitFile: f => emitted.push(f) }, {}, { "assets/index-1.js": {}, "index.html": {} });
  assert.deepEqual(emitted.map(e => e.fileName), ["sw.js", "sw/vendor.js", "sw/models.js"]);
  assert.match(emitted[0].source, /"\.\/assets\/index-1\.js"/);
  assert.equal(emitted[1].source, "// vendor");
  assert.equal(plugin.apply, "build");
});
