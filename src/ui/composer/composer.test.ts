import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, click, enter, inner, media, mount, press, record, settle } from "../testing";
import "../index";

type Comp = HTMLElement & { root: ShadowRoot; value: string; busy: boolean; optionsOpen: boolean; clear(): void; focus(): void };
const field = (c: Comp) => inner<HTMLTextAreaElement>(inner(c, "dl-textarea"), "textarea");
const send = (c: Comp) => inner<HTMLElement>(c, ".send");
const make = (attrs = "") => mount<Comp>(`<dl-composer ${attrs}></dl-composer>`);

test("composer: the Send button sends dl-send with the text and clears the box", () => {
  const c = make();
  const sent = record(c, "dl-send");
  enter(field(c), "hello");
  click(inner(send(c), "button"));
  assert.deepEqual(sent.map(e => (e as CustomEvent).detail), [{ value: "hello" }]);
  assert.equal(c.value, "");
  cleanup();
});
test("composer: Enter sends, Shift+Enter does not, empty or blank text is never sent", () => {
  const c = make();
  const sent = record(c, "dl-send");
  press(field(c), "Enter");
  enter(field(c), "   "); press(field(c), "Enter");
  enter(field(c), "text"); press(field(c), "Enter", { shiftKey: true });
  assert.equal(sent.length, 0);
  press(field(c), "Enter");
  assert.equal(sent.length, 1);
  cleanup();
});
test("composer: a listener that cancels dl-send keeps the text", () => {
  const c = make();
  c.addEventListener("dl-send", e => e.preventDefault());
  enter(field(c), "keep me"); press(field(c), "Enter");
  assert.equal(c.value, "keep me");
  cleanup();
});
test("composer: on a touch screen Enter adds a line; the Send button still sends", () => {
  media("(pointer: coarse)", true);
  const c = make();
  const sent = record(c, "dl-send");
  enter(field(c), "a");
  const notPrevented = press(field(c), "Enter");
  assert.equal(notPrevented, true);
  assert.equal(sent.length, 0);
  click(inner(send(c), "button"));
  assert.equal(sent.length, 1);
  cleanup();
});
test("composer: busy swaps Send for Stop, locks the field, and Stop sends dl-stop", () => {
  const c = make("busy");
  assert.equal(send(c).hidden, true);
  const stop = inner<HTMLElement>(c, ".stop");
  assert.equal(stop.hidden, false);
  assert.equal(stop.getAttribute("variant"), "danger");
  assert.equal(field(c).disabled, true);
  const stops = record(c, "dl-stop");
  click(inner(stop, "button"));
  assert.equal(stops.length, 1);
  c.busy = false;
  assert.equal(send(c).hidden, false);
  assert.equal(inner(c, ".stop").hidden, true);
  assert.equal(field(c).disabled, false);
  cleanup();
});
test("composer: while busy nothing is sent", () => {
  const c = make();
  enter(field(c), "x");
  c.busy = true;
  const sent = record(c, "dl-send");
  inner<HTMLElement>(c, ".send").click();
  press(field(c), "Enter");
  assert.equal(sent.length, 0);
  cleanup();
});
test("composer: the options button appears only when there is content for it, opens the pop-up, closes on Escape and returns focus", async () => {
  const none = make();
  assert.equal(inner(none, ".optsBtn").hidden, true);
  const c = mount<Comp>("<dl-composer><dl-checkbox slot='options'>Use docs</dl-checkbox></dl-composer>");
  await settle();
  const btn = inner<HTMLElement>(c, ".optsBtn");
  assert.equal(btn.hidden, false);
  assert.equal(c.optionsOpen, false);
  click(inner(btn, "button"));
  assert.equal(c.optionsOpen, true);
  assert.equal(inner(c, ".opts").hidden, false);
  press(c.querySelector("dl-checkbox")!, "Escape");
  assert.equal(c.optionsOpen, false);
  assert.equal(c.root.activeElement, btn);
  cleanup();
});
test("composer: a click elsewhere closes the options", async () => {
  const c = mount<Comp>("<dl-composer><dl-checkbox slot='options'>x</dl-checkbox></dl-composer>");
  await settle();
  (c as unknown as { openOptions(): void }).openOptions();
  assert.equal(c.optionsOpen, true);
  click(document.body);
  assert.equal(c.optionsOpen, false);
  cleanup();
});
test("composer: focus() goes to the text field even when the options button was focused last", async () => {
  const c = mount<Comp>("<dl-composer><dl-checkbox slot='options'>x</dl-checkbox></dl-composer>");
  await settle();
  inner<HTMLElement>(c, ".optsBtn").focus();
  c.focus();
  assert.equal(c.root.querySelector("dl-textarea")!.shadowRoot!.activeElement, field(c));
  cleanup();
});
test("composer: value, placeholder and clear()", () => {
  const c = make("placeholder='Ask…' value='start'");
  assert.equal(c.value, "start");
  assert.equal(field(c).placeholder, "Ask…");
  c.clear();
  assert.equal(c.value, "");
  cleanup();
});
