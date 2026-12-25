import { test } from "node:test";
import assert from "node:assert/strict";
import { readZip, writeZip } from "./zip.js";

const text = u => new TextDecoder().decode(u);

test("writeZip output can be read back with the same names and bytes", async () => {
  const zip = writeZip([["a.txt", "hello"], ["dir/b.bin", new Uint8Array([0, 1, 2, 255])], ["unicode/ü.md", "héllo ✓"]]);
  const files = await readZip(zip);
  assert.deepEqual([...files.keys()].sort(), ["a.txt", "dir/b.bin", "unicode/ü.md"]);
  assert.equal(text(files.get("a.txt")), "hello");
  assert.deepEqual([...files.get("dir/b.bin")], [0, 1, 2, 255]);
  assert.equal(text(files.get("unicode/ü.md")), "héllo ✓");
});

test("an empty archive has no files", async () => {
  assert.equal((await readZip(writeZip([]))).size, 0);
});

test("readZip accepts an ArrayBuffer", async () => {
  const zip = writeZip([["x", "1"]]);
  const files = await readZip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  assert.equal(text(files.get("x")), "1");
});

test("text that is not a zip is rejected with a clear message", async () => {
  await assert.rejects(readZip(new TextEncoder().encode("this is not a zip file at all, really")), /Not a valid zip/);
});

test("a corrupted central directory is reported, not thrown as a RangeError", async () => {
  const zip = writeZip([["a.txt", "hello"]]);
  const bad = zip.slice(); bad.set([0xff, 0xff, 0xff, 0x7f], bad.length - 6);
  await assert.rejects(readZip(bad), /zip|Corrupt|invalid/i);
});

test("limits on file count and total size are enforced", async () => {
  const zip = writeZip([["a", "1"], ["b", "2"], ["c", "3"]]);
  await assert.rejects(readZip(zip, { maxFiles: 2 }), /too many|more than|files/i);
  await assert.rejects(readZip(writeZip([["big", "x".repeat(100)]]), { maxTotal: 10 }), /large|size|limit/i);
});
