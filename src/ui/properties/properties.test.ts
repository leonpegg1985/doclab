import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, commit, enter, inner, mount, record, settle } from "../testing";
import "../index";

type Props = HTMLElement & { root: ShadowRoot; value: Record<string, unknown>; count: number; suggestions: string[]; add(name?: string, value?: unknown): void; removeProperty(name: string): void };
const rows = (p: Props) => [...p.root.querySelectorAll<HTMLElement>(".row")];
const part = (row: HTMLElement, name: string) => row.querySelector<HTMLElement>(`[data-part=${name}]`)!;
const nat = (el: HTMLElement) => inner<HTMLInputElement>(el, "input, textarea, select");
const make = (value: Record<string, unknown>) => { const p = mount<Props>("<dl-properties></dl-properties>"); p.value = value; return p; };

test("properties: one row per property, with the type detected from the value", () => {
  const p = make({ title: "Notes", tags: ["a", "b"], done: false, due: "2026-12-25", count: 3, nested: { x: 1 } });
  assert.deepEqual(rows(p).map(r => `${r.dataset["key"]}:${(part(r, "type") as HTMLElement & { value: string }).value}`), ["title:text", "tags:list", "done:checkbox", "due:date", "count:number", "nested:object"]);
  assert.equal(p.count, 6);
  assert.equal((part(rows(p)[1]!, "value") as HTMLElement & { value: string }).value, "a, b");
  assert.equal(part(rows(p)[5]!, "value").hasAttribute("readonly"), true);
  cleanup();
});
test("properties: reading value gives a copy, and setting it draws without sending dl-change", () => {
  const p = mount<Props>("<dl-properties></dl-properties>");
  const changes = record(p, "dl-change");
  const source = { a: "1" };
  p.value = source;
  p.value["a"] = "changed";
  assert.equal(p.value["a"], "1");
  assert.equal(changes.length, 0);
  cleanup();
});
test("properties: typing a value sends dl-change with the whole object", () => {
  const p = make({ title: "Notes", n: 1 });
  const changes = record(p, "dl-change");
  enter(nat(part(rows(p)[0]!, "value")), "Notes!");
  assert.deepEqual((changes[0] as CustomEvent).detail, { key: "title", value: { title: "Notes!", n: 1 } });
  assert.deepEqual(p.value, { title: "Notes!", n: 1 });
  cleanup();
});
test("properties: list values split on commas, tags lose a leading #, numbers become numbers or null", () => {
  const p = make({ tags: ["a"], n: 1 });
  enter(nat(part(rows(p)[0]!, "value")), "a, #b ,c");
  assert.deepEqual(p.value["tags"], ["a", "b", "c"]);
  enter(nat(part(rows(p)[1]!, "value")), "42");
  assert.equal(p.value["n"], 42);
  enter(nat(part(rows(p)[1]!, "value")), "");
  assert.equal(p.value["n"], null);
  cleanup();
});
test("properties: a checkbox value is a boolean", async () => {
  const p = make({ done: false });
  inner<HTMLInputElement>(part(rows(p)[0]!, "value"), "input").click();
  assert.equal(p.value["done"], true);
  cleanup();
  await settle();
});
test("properties: changing the type converts the value and redraws with the type selected", () => {
  const p = make({ n: 3 });
  const sel = inner<HTMLSelectElement>(part(rows(p)[0]!, "type"), "select");
  enter(sel, "text"); commit(sel);
  assert.equal(p.value["n"], "3");
  assert.equal((part(rows(p)[0]!, "type") as HTMLElement & { value: string }).value, "text");
  cleanup();
});
test("properties: renaming keeps the order; a name that exists or __proto__ is rejected with a reason", () => {
  const p = make({ a: "1", b: "2" });
  const rejects = record(p, "dl-reject");
  enter(nat(part(rows(p)[0]!, "name")), "z"); commit(nat(part(rows(p)[0]!, "name")));
  assert.deepEqual(Object.keys(p.value), ["z", "b"]);
  const name = nat(part(rows(p)[0]!, "name"));
  enter(name, "b"); commit(name);
  assert.deepEqual((rejects[0] as CustomEvent).detail, { key: "z", name: "b", reason: "exists" });
  assert.equal((part(rows(p)[0]!, "name") as HTMLElement & { value: string }).value, "z");
  const again = nat(part(rows(p)[0]!, "name"));
  enter(again, "__proto__"); commit(again);
  assert.equal((rejects[1] as CustomEvent).detail.reason, "invalid");
  cleanup();
});
test("properties: add() adds a text property with a free name and focuses its name; remove deletes", () => {
  const p = make({ property: "x" });
  const changes = record(p, "dl-change");
  inner<HTMLElement>(p, ".addBtn").click();
  assert.deepEqual(Object.keys(p.value), ["property", "property2"]);
  assert.equal(p.value["property2"], "");
  assert.equal(document.activeElement, p);
  p.removeProperty("property");
  assert.deepEqual(Object.keys(p.value), ["property2"]);
  assert.equal(changes.length, 2);
  cleanup();
});
test("properties: readonly and no-add lock editing and hide the add button; suggestions go to the name fields", () => {
  const p = mount<Props>("<dl-properties readonly no-add></dl-properties>");
  p.value = { a: "1" };
  assert.equal(inner<HTMLElement>(p, ".add").hidden, true);
  assert.equal(part(rows(p)[0]!, "name").hasAttribute("readonly"), true);
  const q = make({ a: "1" });
  q.suggestions = ["title", "tags"];
  assert.deepEqual([...nat(part(rows(q)[0]!, "name")).list!.options].map(o => o.value), ["title", "tags"]);
  cleanup();
});
test("properties: an empty object shows a note", () => {
  const p = make({});
  assert.equal(inner(p, ".empty").textContent, "No properties.");
  cleanup();
});
