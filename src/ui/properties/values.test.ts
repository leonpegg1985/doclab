import { test } from "node:test";
import assert from "node:assert/strict";
import { PROP_TYPES, convert, listOf, typeOf } from "./values.ts";

test("listOf splits on commas and drops blanks", () => {
  assert.deepEqual(listOf("a, b ,, c"), ["a", "b", "c"]);
  assert.deepEqual(listOf(""), []);
  assert.deepEqual(listOf(" , "), []);
});

test("typeOf picks the editor for a value", () => {
  assert.equal(typeOf("x"), "text");
  assert.equal(typeOf(null), "text");
  assert.equal(typeOf(3), "number");
  assert.equal(typeOf(true), "checkbox");
  assert.equal(typeOf(["a", 1]), "list");
  assert.equal(typeOf([{ a: 1 }]), "object");
  assert.equal(typeOf({ a: 1 }), "object");
  assert.equal(typeOf("2026-01-02"), "date");
  assert.equal(typeOf("2026-01-02T03:04"), "datetime");
  assert.equal(typeOf("2026-01-02 03:04"), "datetime");
  assert.ok(PROP_TYPES.includes("datetime"));
});

test("convert keeps as much as it can", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  assert.equal(convert([1, 2], "text"), "1, 2");
  assert.deepEqual(convert("a, b", "list"), ["a", "b"]);
  assert.deepEqual(convert(["x"], "list"), ["x"]);
  assert.equal(convert("yes", "checkbox"), true);
  assert.equal(convert("no", "checkbox"), false);
  assert.equal(convert("abc", "number"), 0);
  assert.equal(convert("12", "number"), 12);
  assert.equal(convert("", "number"), 0);
  assert.equal(convert("nope", "date", now), "2026-06-01");
  assert.equal(convert("2026-02-03 hi", "date", now), "2026-02-03");
  assert.equal(convert("2026-02-03 04:05:06", "datetime", now), "2026-02-03T04:05");
  assert.equal(convert(5, "datetime", now), "2026-06-01T12:00");
  assert.equal(convert({ a: 1 }, "text"), '{"a":1}');
  assert.deepEqual(convert({ a: 1 }, "object"), { a: 1 });
  assert.equal(convert(null, "text"), "");
});
