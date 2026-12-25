import { test } from "node:test";
import assert from "node:assert/strict";
import { TypeAhead, isPrintable, navigate } from "./keys.ts";

const nav = (key: string, current: number, extra: Partial<Parameters<typeof navigate>[0]> = {}) => navigate({ key, current, count: 5, ...extra });

test("arrow keys move one item and wrap round the ends", () => {
  assert.equal(nav("ArrowDown", 0), 1);
  assert.equal(nav("ArrowDown", 4), 0);
  assert.equal(nav("ArrowUp", 0), 4);
  assert.equal(nav("ArrowUp", 3), 2);
});

test("without wrap the ends stop the movement", () => {
  assert.equal(nav("ArrowDown", 4, { wrap: false }), 4);
  assert.equal(nav("ArrowUp", 0, { wrap: false }), 0);
  assert.equal(nav("ArrowDown", 1, { wrap: false }), 2);
});

test("the orientation decides which arrows are used", () => {
  assert.equal(nav("ArrowRight", 0), null);
  assert.equal(nav("ArrowRight", 0, { orientation: "horizontal" }), 1);
  assert.equal(nav("ArrowLeft", 0, { orientation: "horizontal" }), 4);
  assert.equal(nav("ArrowDown", 0, { orientation: "horizontal" }), null);
  assert.equal(nav("ArrowDown", 0, { orientation: "both" }), 1);
  assert.equal(nav("ArrowRight", 0, { orientation: "both" }), 1);
  assert.equal(nav("ArrowUp", 2, { orientation: "both" }), 1);
  assert.equal(nav("ArrowLeft", 2, { orientation: "both" }), 1);
});

test("disabled items are skipped, also across the wrap", () => {
  const isDisabled = (i: number) => i === 1 || i === 4;
  assert.equal(nav("ArrowDown", 0, { isDisabled }), 2);
  assert.equal(nav("ArrowDown", 3, { isDisabled }), 0);
  assert.equal(nav("ArrowUp", 2, { isDisabled }), 0);
  assert.equal(nav("ArrowUp", 0, { isDisabled }), 3);
  assert.equal(nav("Home", 3, { isDisabled: i => i < 2 }), 2);
  assert.equal(nav("End", 0, { isDisabled: i => i > 2 }), 2);
});

test("when everything else is disabled the focus stays", () => {
  assert.equal(nav("ArrowDown", 2, { isDisabled: i => i !== 2 }), 2);
  assert.equal(nav("Home", 2, { isDisabled: () => true }), 2);
  assert.equal(nav("ArrowDown", 2, { isDisabled: () => true }), 2);
});

test("Home and End", () => {
  assert.equal(nav("Home", 3), 0);
  assert.equal(nav("End", 1), 4);
});

test("with nothing current, Down goes to the first and Up to the last", () => {
  assert.equal(nav("ArrowDown", -1), 0);
  assert.equal(nav("ArrowUp", -1), 4);
  assert.equal(nav("ArrowDown", -1, { isDisabled: i => i === 0 }), 1);
});

test("Page keys jump by the page size, only when asked for", () => {
  assert.equal(nav("PageDown", 0), null);
  assert.equal(navigate({ key: "PageDown", current: 2, count: 30, page: 8 }), 10);
  assert.equal(navigate({ key: "PageDown", current: 25, count: 30, page: 8 }), 29);
  assert.equal(navigate({ key: "PageUp", current: 12, count: 30, page: 8 }), 4);
  assert.equal(navigate({ key: "PageUp", current: 3, count: 30, page: 8 }), 0);
  assert.equal(navigate({ key: "PageDown", current: 0, count: 30, page: 8, isDisabled: i => i === 8 }), 7);
  assert.equal(navigate({ key: "PageUp", current: 20, count: 30, page: 8, isDisabled: i => i === 12 }), 13);
});

test("other keys are left alone, and an empty list does not move", () => {
  assert.equal(nav("a", 1), null);
  assert.equal(nav("Enter", 1), null);
  assert.equal(nav("Tab", 1), null);
  assert.equal(navigate({ key: "ArrowDown", current: -1, count: 0 }), -1);
});

test("isPrintable tells typed characters from shortcuts", () => {
  const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => isPrintable({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  assert.equal(k("a"), true);
  assert.equal(k("7"), true);
  assert.equal(k("Enter"), false);
  assert.equal(k("a", { ctrlKey: true }), false);
  assert.equal(k("a", { metaKey: true }), false);
  assert.equal(k("a", { altKey: true }), false);
});

test("type-ahead finds the next label that starts with the typed letters", () => {
  const labels = ["Alpha", "Banana", "Bravo", "Charlie", "  beta"];
  const t = new TypeAhead(700);
  assert.equal(t.search("c", labels, 0, 1000), 3);
  assert.equal(t.search("b", labels, 3, 5000), 4);          // after a pause: starts over; next "b…" after Charlie wraps to "beta"
  assert.equal(t.search("x", labels, 4, 9000), -1);
});

test("type-ahead: the same letter again cycles, different letters make a prefix", () => {
  const labels = ["Alpha", "Banana", "Bravo", "Brie", "Charlie"];
  const t = new TypeAhead(700);
  assert.equal(t.search("b", labels, 0, 1000), 1);
  assert.equal(t.search("b", labels, 1, 1100), 2);
  assert.equal(t.search("b", labels, 2, 1200), 3);
  assert.equal(t.search("b", labels, 3, 1300), 1);
  const u = new TypeAhead(700);
  assert.equal(u.search("b", labels, 0, 1000), 1);
  assert.equal(u.search("r", labels, 1, 1100), 2);        // "br" from the current item on
  assert.equal(u.search("i", labels, 2, 1200), 3);        // "bri"
});

test("type-ahead forgets what was typed after the timeout, and reset() forgets at once", () => {
  const labels = ["Apple", "Avocado", "Apricot"];
  const t = new TypeAhead(500);
  assert.equal(t.search("a", labels, -1, 0), 0);
  assert.equal(t.search("v", labels, 0, 100), 1);        // "av"
  assert.equal(t.search("a", labels, 1, 1000), 2);       // pause: "a" again, from after the current item
  t.search("a", labels, 0, 2000);
  t.reset();
  assert.equal(t.search("v", labels, 0, 2100), -1);        // without reset() this would have been "av"
});
