import { test } from "node:test";
import assert from "node:assert/strict";
import { supported, permissionOf, askPermission, pickFolder } from "./folder-access.js";

test("folder access needs showDirectoryPicker in a secure context", () => {
  assert.equal(supported({ showDirectoryPicker() {} }), true);
  assert.equal(supported({ showDirectoryPicker() {}, isSecureContext: false }), false);
  assert.equal(supported({}), false);
});

test("permission helpers return the browser's answer, or denied when it throws", async () => {
  const ok = { queryPermission: async ({ mode }) => (mode === "readwrite" ? "granted" : "prompt"), requestPermission: async () => "granted" };
  assert.equal(await permissionOf(ok), "granted");
  assert.equal(await permissionOf(ok, "read"), "prompt");
  assert.equal(await askPermission(ok), "granted");
  const broken = { queryPermission: async () => { throw new Error("x"); }, requestPermission: async () => { throw new Error("x"); } };
  assert.equal(await permissionOf(broken), "denied");
  assert.equal(await askPermission(broken), "denied");
});

test("pickFolder asks for a writable folder and treats closing the picker as no choice", async () => {
  let opts;
  const handle = { name: "docs" };
  assert.equal(await pickFolder({ showDirectoryPicker: async o => { opts = o; return handle; } }), handle);
  assert.equal(opts.mode, "readwrite");
  assert.equal(await pickFolder({ showDirectoryPicker: async () => { throw new DOMException("closed", "AbortError"); } }), null);
  await assert.rejects(pickFolder({ showDirectoryPicker: async () => { throw new DOMException("no", "SecurityError"); } }), /no/);
});
