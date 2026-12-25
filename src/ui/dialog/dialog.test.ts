import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, click, inner, mount, press, record, settle } from "../testing";
import "../index";

type Dlg = HTMLElement & { root: ShadowRoot; open: boolean; show(): void; close(v?: string): void };
type Panel = HTMLElement & { root: ShadowRoot; open: boolean; show(): void; close(v?: string): void; toggle(): void };

test("dialog: show opens it modally with its heading; Escape and close() close it with dl-close and a return value", async () => {
  const d = mount<Dlg>("<dl-dialog heading='Delete page?'><span>sure?</span><dl-button slot='actions'>Cancel</dl-button></dl-dialog>");
  assert.equal(inner<HTMLDialogElement>(d, "dialog").open, false);
  await settle();
  d.show();
  assert.equal(inner<HTMLDialogElement>(d, "dialog").open, true);
  assert.equal(inner(d, "[part=title]").textContent?.trim(), "Delete page?");
  const closed = record(d, "dl-close");
  press(inner(d, "dialog"), "Escape");
  await settle();
  assert.equal(d.open, false);
  assert.equal(closed.length, 1);
  d.show(); d.close("ok"); await settle();
  assert.equal((closed[1] as CustomEvent).detail.returnValue, "ok");
  cleanup();
});
test("dialog: the open attribute opens it, and it returns focus to what had it", async () => {
  const opener = mount("<button>open</button>");
  opener.focus();
  const d = mount<Dlg>("<dl-dialog heading='x' open><dl-button slot='actions'>OK</dl-button></dl-dialog>");
  await settle();
  assert.equal(inner<HTMLDialogElement>(d, "dialog").open, true);
  d.close(); await settle();
  assert.equal(document.activeElement, opener);
  cleanup();
});
test("panel: open shows it with a heading and a close button; closing sends dl-before-close then dl-close", async () => {
  const p = mount<Panel>("<dl-panel heading='Local models'><p>body</p></dl-panel>");
  const events: string[] = [];
  for (const t of ["dl-open", "dl-before-close", "dl-close"]) p.addEventListener(t, e => events.push(t + ":" + JSON.stringify((e as CustomEvent).detail ?? "")));
  p.show(); await settle();
  assert.equal(p.open, true);
  assert.equal(inner(p, "[part=title]").textContent?.trim(), "Local models");
  click(inner(inner(p, "[part=close]"), "button"));
  await settle();
  assert.equal(p.open, false);
  assert.deepEqual(events.map(e => e.split(":")[0]), ["dl-open", "dl-before-close", "dl-close"]);
  assert.match(events[1]!, /"reason":"close"/);
  cleanup();
});
test("panel: dl-before-close can be cancelled; persistent ignores Escape; close() in code does not ask", async () => {
  const p = mount<Panel>("<dl-panel heading='x'></dl-panel>");
  p.show(); await settle();
  p.addEventListener("dl-before-close", e => e.preventDefault());
  press(inner(p, "dialog"), "Escape"); await settle();
  assert.equal(p.open, true, "cancelled");
  p.close(); await settle();
  assert.equal(p.open, false, "code is not asked");
  const q = mount<Panel>("<dl-panel heading='y' persistent></dl-panel>");
  q.show(); await settle();
  press(inner(q, "dialog"), "Escape"); await settle();
  assert.equal(q.open, true);
  cleanup();
});
test("panel: toggle(), and closable=false hides the close button", async () => {
  const p = mount<Panel>("<dl-panel heading='x' closable='false'></dl-panel>");
  p.toggle(); await settle(); assert.equal(p.open, true);
  assert.equal(inner(p, "[part=close]").hidden, true);
  p.toggle(); await settle(); assert.equal(p.open, false);
  cleanup();
});
