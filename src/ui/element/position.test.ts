import { test } from "node:test";
import assert from "node:assert/strict";
import { computePlacement } from "./position.ts";

const view = { width: 1000, height: 800 };
const size = { width: 100, height: 50 };
const anchor = { left: 400, top: 300, width: 80, height: 30 };

test("below the anchor, centred, by default", () => {
  assert.deepEqual(computePlacement(anchor, size, view), { x: 390, y: 336, side: "bottom" });
});

test("above, to the left and to the right", () => {
  assert.deepEqual(computePlacement(anchor, size, view, { side: "top" }), { x: 390, y: 244, side: "top" });
  assert.deepEqual(computePlacement(anchor, size, view, { side: "right" }), { x: 486, y: 290, side: "right" });
  assert.deepEqual(computePlacement(anchor, size, view, { side: "left" }), { x: 294, y: 290, side: "left" });
});

test("alignment along the side", () => {
  assert.equal(computePlacement(anchor, size, view, { align: "start" }).x, 400);
  assert.equal(computePlacement(anchor, size, view, { align: "end" }).x, 380);
  assert.equal(computePlacement(anchor, size, view, { side: "right", align: "start" }).y, 300);
  assert.equal(computePlacement(anchor, size, view, { side: "right", align: "end" }).y, 280);
});

test("gap and margin are options", () => {
  assert.equal(computePlacement(anchor, size, view, { gap: 0 }).y, 330);
  assert.equal(computePlacement({ ...anchor, left: 2 }, size, view, { margin: 20 }).x, 20);
});

test("flips to the other side when the preferred one has no room but the other has", () => {
  const low = { left: 400, top: 760, width: 80, height: 30 };
  assert.deepEqual(computePlacement(low, size, view), { x: 390, y: 704, side: "top" });
  const high = { left: 400, top: 5, width: 80, height: 30 };
  assert.deepEqual(computePlacement(high, size, view, { side: "top" }), { x: 390, y: 41, side: "bottom" });
  const edge = { left: 960, top: 300, width: 30, height: 30 };
  assert.equal(computePlacement(edge, size, view, { side: "right" }).side, "left");
});

test("does not flip when it is switched off, or when the other side has no room either", () => {
  const low = { left: 400, top: 760, width: 80, height: 30 };
  assert.equal(computePlacement(low, size, view, { flip: false }).side, "bottom");
  const tall = { width: 100, height: 700 };
  assert.equal(computePlacement({ left: 400, top: 350, width: 80, height: 30 }, tall, view).side, "bottom");
});

test("stays inside the window along the other axis", () => {
  assert.equal(computePlacement({ left: 0, top: 300, width: 20, height: 30 }, size, view).x, 8);
  assert.equal(computePlacement({ left: 990, top: 300, width: 10, height: 30 }, size, view).x, 892);
  assert.equal(computePlacement({ left: 400, top: 2, width: 80, height: 10 }, size, view, { side: "right", align: "center" }).y, 8);
});

test("a popup larger than the window sits at the margin", () => {
  const p = computePlacement(anchor, { width: 2000, height: 50 }, view);
  assert.equal(p.x, 8);
});
