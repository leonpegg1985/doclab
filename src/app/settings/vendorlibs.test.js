import { test } from "node:test";
import assert from "node:assert/strict";
import { libZipPath, fmtLibSize, crc32, zipStore, checkVendored } from "./vendorlibs.js";
import { readZip } from "../core/zip.js";

test("a cached library URL maps to its vendor/ path", () => {
  assert.equal(libZipPath("https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js"), "vendor/cdn.jsdelivr.net/npm/marked/lib/marked.esm.js");
  assert.equal(fmtLibSize(2048), "2.0 KB");
});

test("crc32 matches the standard value", () => assert.equal(crc32(new TextEncoder().encode("hello")).toString(16), "3610a686"));

test("zipStore makes an archive that the zip reader opens", async () => {
  const blob = zipStore([{ name: "a.txt", data: new TextEncoder().encode("hi") }, { name: "d/b.txt", data: new TextEncoder().encode("there") }]);
  const files = await readZip(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual([...files.keys()], ["a.txt", "d/b.txt"]);
  assert.equal(new TextDecoder().decode(files.get("d/b.txt")), "there");
});

test("checkVendored counts files found and ignores HTML fallback pages", async () => {
  const fetchFn = async url => {
    const path = new URL(url).pathname;
    if (path.endsWith("/yes.js")) return new Response("x", { status: 200, headers: { "content-type": "text/javascript" } });
    if (path.endsWith("/spa.js")) return new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
    return new Response("nf", { status: 404 });
  };
  const r = await checkVendored([{ path: "vendor/yes.js" }, { path: "vendor/spa.js" }, { path: "vendor/no.js" }], "http://localhost/", fetchFn);
  assert.deepEqual(r, { found: 1, total: 3 });
});
