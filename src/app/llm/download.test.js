import { test } from "node:test";
import assert from "node:assert/strict";
import { fmt, fmtT } from "./download.js";

test("fmt picks KB, MB or GB", () => {
  assert.equal(fmt(500), "1 KB");
  assert.equal(fmt(2.5e6), "2.5 MB");
  assert.equal(fmt(3e9), "3.00 GB");
});

test("fmtT shows seconds, minutes or a dash when unknown", () => {
  assert.equal(fmtT(30), "30 s");
  assert.equal(fmtT(125), "3 min");
  assert.equal(fmtT(Infinity), "–");
});
