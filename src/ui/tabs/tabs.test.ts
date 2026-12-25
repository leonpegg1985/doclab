import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, click, inner, mount, press, record, settle } from "../testing";
import "../index";

type Tabs = HTMLElement & { root: ShadowRoot; selected: string };
const buttons = (t: HTMLElement) => [...(t as unknown as { root: ShadowRoot }).root.querySelectorAll<HTMLButtonElement>("button.tab")];
const make = () => mount<Tabs>("<dl-tabs><dl-tab name='a' label='Alpha'>A body</dl-tab><dl-tab name='b' label='Beta'>B body</dl-tab><dl-tab name='c' label='Gamma' disabled>C body</dl-tab></dl-tabs>");

test("tabs: one button per tab, the first enabled tab opens, only its panel is shown", async () => {
  const t = make();
  await settle();
  assert.deepEqual(buttons(t).map(b => b.textContent), ["Alpha", "Beta", "Gamma"]);
  assert.equal(buttons(t)[0]!.getAttribute("aria-selected"), "true");
  assert.deepEqual([...t.querySelectorAll("dl-tab")].map(x => x.hasAttribute("selected")), [true, false, false]);
  assert.equal(buttons(t)[2]!.disabled, true);
  cleanup();
});
test("tabs: clicking a tab opens it and sends dl-change with its name", async () => {
  const t = make();
  await settle();
  const changes = record(t, "dl-change");
  click(buttons(t)[1]!);
  assert.equal(t.selected, "b");
  assert.deepEqual(changes.map(e => (e as CustomEvent).detail), [{ name: "b" }]);
  assert.equal(t.querySelector("dl-tab[name=b]")!.hasAttribute("selected"), true);
  cleanup();
});
test("tabs: setting selected opens that tab (and a missing name falls back to the first)", async () => {
  const t = make();
  await settle();
  t.selected = "b"; await settle();
  assert.equal(buttons(t)[1]!.getAttribute("aria-selected"), "true");
  t.setAttribute("selected", "zzz"); await settle();
  assert.equal(buttons(t)[0]!.getAttribute("aria-selected"), "true");
  cleanup();
});
test("tabs: arrow keys, Home and End move between enabled tabs", async () => {
  const t = make();
  await settle();
  press(buttons(t)[0]!, "ArrowRight");
  assert.equal(t.selected, "b");
  press(buttons(t)[1]!, "ArrowRight");
  assert.equal(t.selected, "a", "wraps past the disabled tab");
  press(buttons(t)[0]!, "End");
  assert.equal(t.selected, "b");
  press(buttons(t)[1]!, "Home");
  assert.equal(t.selected, "a");
  cleanup();
});
test("tabs: a tab whose label changes redraws the buttons", async () => {
  const t = make();
  await settle();
  t.querySelector("dl-tab")!.setAttribute("label", "Renamed");
  await settle();
  assert.equal(buttons(t)[0]!.textContent, "Renamed");
  cleanup();
});
test("tabs: tabs added later appear", async () => {
  const t = make();
  await settle();
  t.append(Object.assign(document.createElement("dl-tab"), { innerHTML: "D" }));
  t.lastElementChild!.setAttribute("label", "Delta"); t.lastElementChild!.setAttribute("name", "d");
  await settle();
  assert.equal(buttons(t).length, 4);
  assert.ok(inner(t, "[role=tablist]"));
  cleanup();
});
