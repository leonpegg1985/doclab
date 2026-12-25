import { test } from "node:test";
import assert from "node:assert/strict";
import { safePath, pathLike, langExt, langOfPath, extractFiles, scanMessages, statusOf, applyEntries, projectZipEntries, projectToExport } from "./project.js";

const MD = "Here is code:\n\n```js\n// file: src/index.js\nconsole.log(1)\n```\n\nand\n\n```html index.html\n<h1>x</h1>\n```\n";

test("safePath accepts relative paths and rejects traversal", () => {
  assert.equal(safePath("src/app.js"), "src/app.js");
  assert.equal(safePath("a//b.js"), "a/b.js");
  assert.equal(safePath("/abs"), "abs");
  assert.equal(safePath("../etc/passwd"), null);
  assert.equal(safePath("C:\\x"), null);
});

test("pathLike rejects version numbers, links and abbreviations", () => {
  assert.equal(pathLike("src/app.js"), true);
  for (const s of ["1.2.3", "https://x.y", "e.g."]) assert.equal(pathLike(s), false, s);
});

test("language and extension lookups", () => {
  assert.equal(langExt("js"), "js");
  assert.equal(langExt("python"), "py");
  assert.equal(langExt("nope"), null);
  assert.equal(langOfPath("a/b.py"), "py");
});

test("extractFiles reads file names from a comment line or the fence info string", () => {
  const files = extractFiles(MD);
  assert.deepEqual(files.map(f => [f.path, f.lang, f.via]), [["src/index.js", "js", "comment"], ["index.html", "html", "info"]]);
  assert.equal(files[0].content, "console.log(1)\n");
});

test("code blocks without a file name are not turned into files", () => {
  assert.deepEqual(extractFiles("```js\nlet a = 1;\n```").filter(f => !f.guessed), []);
});

test("scanMessages numbers the message each file came from", () => {
  const found = scanMessages([{ role: "user", content: "hi" }, { role: "assistant", content: MD }]);
  assert.deepEqual(found.map(f => [f.path, f.msg]), [["src/index.js", 1], ["index.html", 1]]);
});

test("a new project applies entries, then recognises them as unchanged", () => {
  const project = { id: "p", name: "Demo", files: {} };
  const entries = extractFiles(MD);
  assert.deepEqual(entries.map(e => statusOf(project, e)), ["new", "new"]);
  const r = applyEntries(project, entries, 1000);
  assert.deepEqual(Object.keys(project.files).sort(), ["index.html", "src/index.js"]);
  assert.equal(r.added, 2);
  assert.deepEqual(entries.map(e => statusOf(project, e)), ["same", "same"]);
  assert.equal(applyEntries(project, entries, 2000).same, 2);
});

test("a changed file is reported as changed and keeps its earlier version", () => {
  const project = { id: "p", name: "Demo", files: {} };
  applyEntries(project, [{ path: "a.js", lang: "js", content: "1", msg: 0 }], 1);
  const next = { path: "a.js", lang: "js", content: "2", msg: 2 };
  assert.equal(statusOf(project, next), "changed");
  applyEntries(project, [next], 2);
  assert.equal(project.files["a.js"].content, "2");
  assert.ok(project.files["a.js"].versions);
});

test("project zip and export list every file", () => {
  const project = { id: "p", name: "Demo", files: {} };
  applyEntries(project, extractFiles(MD), 1000);
  assert.deepEqual(projectZipEntries(project).map(e => e[0]), ["index.html", "src/index.js"]);
  assert.deepEqual(projectToExport(project).files.map(f => f.path), ["index.html", "src/index.js"]);
});
