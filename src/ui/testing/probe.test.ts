import { test } from "node:test";
import assert from "node:assert/strict";
import html from "../element/element.html?raw";
import { navigate } from "../element/keys";

test("the loader resolves ?raw files, extensionless imports and .ts", () => {
  assert.equal(typeof html, "string");
  assert.equal(navigate({ key: "ArrowDown", current: 0, count: 3 }), 1);
});
