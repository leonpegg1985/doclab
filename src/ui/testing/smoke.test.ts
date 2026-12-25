import "./setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mount, cleanup } from "./index";

test("smoke: the library loads in the emulator and a button renders", async () => {
  await import("../index");
  const b = mount<HTMLElement>("<dl-button>Save</dl-button>");
  assert.ok(b.shadowRoot);
  assert.equal(b.localName, "dl-button");
  cleanup();
});
