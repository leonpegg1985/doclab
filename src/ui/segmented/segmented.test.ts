import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, click, mount, press, record, settle } from "../testing";
import "../index";

type Seg = HTMLElement & { root: ShadowRoot; value: string };
const make = () => mount<Seg>("<dl-segmented name='view' value='chat' label='View'><dl-segment value='docs'>Docs</dl-segment><dl-segment value='chat' badge='2'>Chat</dl-segment><dl-segment value='off' disabled>Off</dl-segment></dl-segmented>");
const seg = (s: Seg, v: string) => s.querySelector<HTMLElement>(`dl-segment[value=${v}]`)!;

test("segmented: the value marks one segment selected and sets radio roles", async () => {
  const s = make();
  await settle();
  assert.equal(s.value, "chat");
  assert.equal(seg(s, "chat").getAttribute("aria-checked"), "true");
  assert.equal(seg(s, "docs").getAttribute("aria-checked"), "false");
  assert.equal(seg(s, "docs").getAttribute("role"), "radio");
  assert.equal(seg(s, "chat").getAttribute("tabindex"), "0");
  assert.equal(seg(s, "docs").getAttribute("tabindex"), "-1");
  cleanup();
});
test("segmented: clicking a segment chooses it with input and change events and form data", async () => {
  const f = mount<HTMLFormElement>("<form><dl-segmented name='view' value='chat'><dl-segment value='docs'>Docs</dl-segment><dl-segment value='chat'>Chat</dl-segment></dl-segmented></form>");
  const s = f.querySelector<Seg>("dl-segmented")!;
  await settle();
  const changes = record(s, "change");
  click(f.querySelector("dl-segment[value=docs]")!);
  assert.equal(s.value, "docs");
  assert.equal(changes.length, 1);
  assert.equal(new FormData(f).get("view"), "docs");
  f.reset();
  assert.equal(s.value, "chat");
  cleanup();
});
test("segmented: arrow keys move the choice and skip disabled segments", async () => {
  const s = make();
  await settle();
  press(seg(s, "chat"), "ArrowRight");
  assert.equal(s.value, "docs", "wraps past the disabled one");
  press(seg(s, "docs"), "ArrowLeft");
  assert.equal(s.value, "chat");
  press(seg(s, "chat"), "Home");
  assert.equal(s.value, "docs");
  cleanup();
});
test("segmented: a disabled segment cannot be chosen", async () => {
  const s = make();
  await settle();
  click(seg(s, "off"));
  assert.equal(s.value, "chat");
  cleanup();
});
