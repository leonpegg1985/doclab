import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, inner, mount, record } from "../testing";
import "../index";

test("tag: removable shows a remove button; dl-remove can be cancelled, otherwise the tag removes itself", () => {
  const t = mount("<dl-tag removable remove-label='Drop wasm'>wasm</dl-tag>");
  const b = inner<HTMLElement>(t, "button");
  assert.equal(b.getAttribute("aria-label"), "Drop wasm");
  let cancel = true;
  t.addEventListener("dl-remove", e => { if (cancel) e.preventDefault(); });
  b.click();
  assert.equal(t.isConnected, true);
  cancel = false; b.click();
  assert.equal(t.isConnected, false);
  cleanup();
});
test("tag: a plain tag has no remove button", () => {
  const t = mount("<dl-tag variant='ok'>active</dl-tag>");
  assert.equal(inner<HTMLElement>(t, "button").hidden, true);
  cleanup();
});
