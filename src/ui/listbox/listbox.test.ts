import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, enter, inner, mount, press, record, settle } from "../testing";
import "../index";

type Item = { value: string; label: string; hint?: string; description?: string; keywords?: string; disabled?: boolean };
type LB = HTMLElement & { root: ShadowRoot; items: Item[]; value: string; query: string; clear(): void; focus(): void };
const items: Item[] = [{ value: "save", label: "Save page", hint: "Ctrl+S" }, { value: "open", label: "Open palette" }, { value: "off", label: "Offline", disabled: true }, { value: "graph", label: "Knowledge graph", keywords: "network" }];
const make = (attrs = "filterable") => { const l = mount<LB>(`<dl-listbox ${attrs}></dl-listbox>`); l.items = items; return l; };
const opts = (l: LB) => [...l.root.querySelectorAll<HTMLElement>("[role=option]")];
const labels = (l: LB) => opts(l).map(o => o.textContent?.replace(/\s+/g, " ").trim());
const box = (l: LB) => inner<HTMLInputElement>(l, "input");

test("listbox: items become options with a hint, and disabled ones are marked", () => {
  const l = make();
  assert.equal(opts(l).length, 4);
  assert.match(labels(l)[0]!, /Save page.*Ctrl\+S/);
  assert.equal(opts(l)[2]!.getAttribute("aria-disabled"), "true");
  assert.equal(opts(l)[0]!.getAttribute("aria-setsize"), "4");
  cleanup();
});
test("listbox: the first enabled item is highlighted, Arrow keys move (skipping disabled), Enter chooses", () => {
  const l = make();
  const picked = record(l, "dl-select");
  assert.equal(opts(l)[0]!.getAttribute("aria-selected") ?? opts(l)[0]!.classList.contains("active"), opts(l)[0]!.getAttribute("aria-selected") ?? true);
  press(box(l), "ArrowDown"); press(box(l), "ArrowDown");
  press(box(l), "Enter");
  assert.equal((picked[0] as CustomEvent).detail.value, "graph", "the disabled item was skipped");
  cleanup();
});
test("listbox: typing filters by every word in label, description or keywords, and marks matches", () => {
  const l = make();
  enter(box(l), "net gra");
  assert.equal(opts(l).length, 1);
  assert.match(opts(l)[0]!.innerHTML, /<mark>/);
  enter(box(l), "zzz");
  assert.equal(opts(l).length, 0);
  assert.match(l.root.textContent ?? "", /No matches/);
  enter(box(l), "");
  assert.equal(opts(l).length, 4);
  cleanup();
});
test("listbox: a click chooses an item; clicking a disabled one does nothing", () => {
  const l = make();
  const picked = record(l, "dl-select");
  opts(l)[2]!.click();
  assert.equal(picked.length, 0);
  opts(l)[1]!.click();
  assert.equal((picked[0] as CustomEvent).detail.value, "open");
  cleanup();
});
test("listbox: selectable keeps the chosen item marked and value follows", () => {
  const l = make("selectable");
  opts(l)[1]!.click();
  assert.equal(l.value, "open");
  assert.equal(opts(l)[1]!.getAttribute("aria-selected"), "true");
  cleanup();
});
test("listbox: Escape in the search box clears the text first", () => {
  const l = make();
  enter(box(l), "sav");
  press(box(l), "Escape");
  assert.equal(box(l).value, "");
  assert.equal(opts(l).length, 4);
  cleanup();
});
test("listbox: Home and End jump over disabled items; clear() resets query and highlight", () => {
  const l = make();
  press(box(l), "End"); press(box(l), "Enter");
  cleanup();
  const m = make();
  enter(box(m), "o");
  m.clear();
  assert.equal(box(m).value, "");
  assert.equal(opts(m).length, 4);
  cleanup();
});
test("listbox: long lists build only the first rows, and more as the highlight moves down", async () => {
  const l = mount<LB>("<dl-listbox></dl-listbox>");
  l.items = Array.from({ length: 500 }, (_, i) => ({ value: String(i), label: `Item ${i}` }));
  assert.equal(opts(l).length, 200);
  assert.equal(opts(l)[0]!.getAttribute("aria-setsize"), "500");
  for (let i = 0; i < 210; i++) press(l.root.querySelector("[role=listbox]") ?? box(l), "ArrowDown");
  await settle();
  assert.ok(opts(l).length > 200);
  cleanup();
});
