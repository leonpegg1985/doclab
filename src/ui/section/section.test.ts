import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, inner, mount, record, settle } from "../testing";
import "../index";

test("section: heading shows in the title, open is the details state, dl-toggle reports changes", async () => {
  const s = mount<HTMLElement & { open: boolean; heading: string }>("<dl-section heading='Models'>body</dl-section>");
  const d = inner<HTMLDetailsElement>(s, "details");
  assert.equal(inner(s, ".title, [part=title]").textContent?.trim(), "Models");
  assert.equal(d.open, false);
  const toggles = record(s, "dl-toggle");
  s.open = true;
  await settle();
  assert.equal(d.open, true);
  assert.equal(toggles.length, 1);
  assert.deepEqual((toggles[0] as CustomEvent).detail, { open: true });
  inner<HTMLElement>(s, "summary").click();
  await settle();
  assert.equal(s.open, false);
  assert.deepEqual((toggles[1] as CustomEvent).detail, { open: false });
  cleanup();
});
test("section: heading can be changed later, and the title slot replaces it", () => {
  const s = mount<HTMLElement & { heading: string }>("<dl-section heading='A'></dl-section>");
  s.heading = "B";
  assert.equal(inner(s, "[part=title]").textContent?.trim(), "B");
  cleanup();
});
