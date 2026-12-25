import { test } from "node:test";
import assert from "node:assert/strict";
import { API_VERSION, PERMISSIONS, permForHook, mime, validPath, validateManifest, normalizePackage } from "./manifest.js";

const enc = s => new TextEncoder().encode(s);
const files = new Map([["index.js", new Uint8Array(1)], ["style.css", new Uint8Array(1)]]);
const base = { id: "my-ext", name: "My", version: "1.0.0", main: "index.js" };

test("a complete manifest is accepted and normalised", () => {
  const m = validateManifest({ ...base, styles: ["style.css"], permissions: ["ui", "ui", "docs.read"], hosts: ["api.x.com", "*.y.com"] }, files);
  assert.equal(m.id, "my-ext");
  assert.deepEqual(m.permissions, ["ui", "docs.read"]);
  assert.deepEqual(m.hosts, ["api.x.com", "*.y.com"]);
  assert.equal(m.apiVersion, API_VERSION);
  assert.deepEqual(m.settings, []);
});

test("each rule gives a specific message", () => {
  const msg = m => { try { validateManifest(m, files); } catch (e) { return e.message; } return "accepted"; };
  assert.match(msg({}), /"id" must be 2-63/);
  assert.match(msg({ ...base, id: "X" }), /"id" must be/);
  assert.match(msg({ ...base, version: "1" }), /"version" must look like 1\.2\.3/);
  assert.match(msg({ ...base, main: "nope.js" }), /"main" must be a \.js file inside the zip/);
  assert.match(msg({ ...base, permissions: ["root"] }), /unknown permission/);
  assert.match(msg({ ...base, hosts: ["bad host"] }), /"hosts"/);
  assert.match(msg({ ...base, apiVersion: API_VERSION + 1 }), /needs apiVersion/);
  assert.match(msg({ id: "ok", name: "n", version: "1.0.0" }), /needs "main" and\/or "styles"/);
  assert.match(msg({ ...base, settings: [{ key: "a", label: "A", type: "select" }] }), /select needs options/);
});

test("a styles-only extension is allowed", () => {
  assert.equal(validateManifest({ id: "theme-x", name: "T", version: "1.0.0", styles: ["style.css"] }, files).main, null);
});

test("every permission has a description for the install prompt", () => {
  for (const [name, text] of Object.entries(PERMISSIONS)) assert.ok(text.length > 10, name);
});

test("hook names map to the permission they need", () => {
  assert.equal(permForHook("chat:send"), "chat");
  assert.equal(permForHook("doc:beforeSave"), "docs.write");
  assert.equal(permForHook("doc:opened"), "docs.read");
  assert.equal(permForHook("model:ready"), "models");
  assert.equal(permForHook("retrieve:results"), "docs.read");
  assert.equal(permForHook("ext:anything"), null);
});

test("event names that merely start with 'doc' need docs.read, so extensions use the ext: prefix for their own events", () => {
  assert.equal(permForHook("doclab-importer:ready"), "docs.read");
  assert.equal(permForHook("ext:doclab-importer:ready"), null);
});

test("file names are checked and served with the right type", () => {
  assert.ok(validPath("a/b.js"));
  for (const bad of ["../x", "a\\b", "/a", "", "a".repeat(250)]) assert.equal(validPath(bad), false, bad);
  assert.equal(mime("a.js"), "text/javascript");
  assert.equal(mime("b.CSS"), "text/css");
  assert.equal(mime("c.unknown"), "application/octet-stream");
});

test("normalizePackage accepts one wrapping folder and keeps paths relative to it", () => {
  const pkg = normalizePackage(new Map([["wrap/manifest.json", enc(JSON.stringify(base))], ["wrap/index.js", new Uint8Array(2)], ["wrap/assets/a.png", new Uint8Array(1)]]));
  assert.equal(pkg.manifest.id, "my-ext");
  assert.deepEqual([...pkg.files.keys()].sort(), ["assets/a.png", "index.js", "manifest.json"]);
});

test("normalizePackage rejects a missing or broken manifest and unsafe names", () => {
  assert.throws(() => normalizePackage(new Map([["a.js", new Uint8Array(1)]])), /manifest\.json was not found/);
  assert.throws(() => normalizePackage(new Map([["manifest.json", enc("{bad")]])), /not valid JSON/);
  assert.throws(() => normalizePackage(new Map([["manifest.json", enc(JSON.stringify(base))], ["index.js", new Uint8Array(1)], ["../evil.js", new Uint8Array(1)]])), /Unsafe or unsupported file name/);
});
