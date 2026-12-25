import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, inner, mount, shadowText } from "../testing";
import "../index";

test("progress: a value sets the width of the bar, the aria values on the element and optional text", () => {
  const p = mount("<dl-progress value='40' label='Downloading' show-value></dl-progress>");
  assert.equal(p.getAttribute("aria-valuenow"), "40");
  assert.equal(p.getAttribute("aria-valuemax"), "100");
  assert.equal(p.getAttribute("aria-label"), "Downloading");
  assert.equal(inner(p, "div.bar").style.width, "40%");
  assert.match(shadowText(p), /40%/);
  cleanup();
});
test("progress: no value is indeterminate; max changes the ratio; reaching max marks it complete", () => {
  const p = mount<HTMLElement>("<dl-progress></dl-progress>");
  assert.equal(p.hasAttribute("aria-valuenow"), false);
  assert.equal(inner(p, "div.bar").style.width, "");
  p.setAttribute("max", "8"); p.setAttribute("value", "2");
  assert.equal(inner(p, "div.bar").style.width, "25%");
  p.setAttribute("value", "8");
  assert.equal(p.hasAttribute("data-complete"), true);
  cleanup();
});
