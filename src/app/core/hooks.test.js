import { test } from "node:test";
import assert from "node:assert/strict";
import { hooks } from "./hooks.js";

const name = () => "t:" + Math.random().toString(36).slice(2);

test("emit calls observers in priority order and ignores return values", async () => {
  const n = name(), seen = [];
  hooks.on(n, () => { seen.push("late"); return "ignored"; }, "a", 20);
  hooks.on(n, () => { seen.push("early"); }, "a", 5);
  hooks.on(n, () => { seen.push("default"); }, "a");
  await hooks.emit(n, {});
  assert.deepEqual(seen, ["early", "default", "late"]);
  hooks.off("a");
});

test("an error in one observer is logged and does not stop the others", async () => {
  const n = name(), seen = [], orig = console.error;
  console.error = () => {};
  hooks.on(n, () => { throw new Error("boom"); }, "bad", 1);
  hooks.on(n, () => seen.push("ok"), "good", 2);
  await hooks.emit(n);
  console.error = orig;
  assert.deepEqual(seen, ["ok"]);
  hooks.off("bad"); hooks.off("good");
});

test("filter passes the value through each handler; undefined keeps it", async () => {
  const n = name();
  hooks.on(n, v => v + 1, "f", 1);
  hooks.on(n, () => undefined, "f", 2);
  hooks.on(n, (v, info) => v * info.k, "f", 3);
  assert.equal(await hooks.filter(n, 1, { k: 10 }), 20);
  hooks.off("f");
});

test("filter stops when a handler returns null", async () => {
  const n = name(); let reached = false;
  hooks.on(n, () => null, "f", 1);
  hooks.on(n, () => { reached = true; return 1; }, "f", 2);
  assert.equal(await hooks.filter(n, { a: 1 }), null);
  assert.equal(reached, false);
  hooks.off("f");
});

test("filterSync ignores async handlers with a warning", () => {
  const n = name(), orig = console.warn; let warned = false;
  console.warn = () => { warned = true; };
  hooks.on(n, async v => v + "!", "s", 1);
  hooks.on(n, v => v + "?", "s", 2);
  assert.equal(hooks.filterSync(n, "x"), "x?");
  console.warn = orig;
  assert.ok(warned);
  hooks.off("s");
});

test("off(owner) removes only that owner's handlers; the returned function removes one handler", async () => {
  const n = name(), seen = [];
  hooks.on(n, () => seen.push("a"), "A");
  const off = hooks.on(n, () => seen.push("b"), "B");
  hooks.on(n, () => seen.push("c"), "C");
  hooks.off("A");
  off();
  await hooks.emit(n);
  assert.deepEqual(seen, ["c"]);
  assert.equal(hooks.has(n), true);
  hooks.off("C");
  assert.equal(hooks.has(n), false);
});
