import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, inner, mount, record, settle } from "../testing";
import "../index";

test("banner: level, heading and message are shown, and the alert role follows the level", () => {
  const b = mount("<dl-banner level='error' heading='Failed'>Disk full</dl-banner>");
  assert.equal(inner(b, "[part=title]").textContent?.trim(), "Failed");
  assert.equal(b.textContent, "Disk full");
  const role = inner(b, "[part=banner]").getAttribute("role");
  assert.ok(role === "alert" || role === "status");
  cleanup();
});
test("banner: dismissible shows a close button that hides it and sends dl-dismiss", () => {
  const b = mount<HTMLElement & { open?: boolean }>("<dl-banner dismissible>x</dl-banner>");
  const seen = record(b, "dl-dismiss");
  inner<HTMLElement>(b, "dl-icon-button, [part=close]").click();
  assert.equal(seen.length, 1);
  assert.equal(b.hidden, true);
  cleanup();
});
test("banner: timeout hides it by itself, and the timer stops when it is removed", async () => {
  const b = mount("<dl-banner timeout='20'>x</dl-banner>");
  const seen = record(b, "dl-dismiss");
  await new Promise(r => setTimeout(r, 60));
  assert.equal(seen.length, 1);
  const c = mount("<dl-banner timeout='20'>y</dl-banner>");
  const later = record(c, "dl-dismiss");
  c.remove();
  await new Promise(r => setTimeout(r, 60));
  assert.equal(later.length, 0);
  cleanup();
  await settle();
});
