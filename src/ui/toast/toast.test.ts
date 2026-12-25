import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, inner, mount, press, record, settle } from "../testing";
import "../index";

type Region = HTMLElement & { root: ShadowRoot; show(o: { level?: string; heading?: string; message?: string; timeout?: number; action?: { label: string; run(): void } }): HTMLElement; clear(): void; toasts: HTMLElement[] };

test("toast: it shows heading and message, announces warnings as alerts, and closes with Escape", async () => {
  const t = mount("<dl-toast level='warn' heading='Careful'>Low disk</dl-toast>");
  assert.equal(inner(t, "[part=title]").textContent?.trim(), "Careful");
  assert.equal(t.getAttribute("role"), "alert");
  const gone = record(t, "dl-dismiss");
  press(t, "Escape");
  await new Promise(r => setTimeout(r, 400));
  assert.equal(gone.length, 1);
  assert.equal(t.isConnected, false);
  cleanup();
});
test("toast: an ok toast is polite and a timeout removes it", async () => {
  const t = mount("<dl-toast level='ok' timeout='20'>Saved</dl-toast>");
  assert.equal(t.getAttribute("role"), "status");
  await new Promise(r => setTimeout(r, 400));
  assert.equal(t.isConnected, false);
  cleanup();
});
test("toast-region: show() adds toasts, keeps at most max, and clear() removes them", async () => {
  const r = mount<Region>("<dl-toast-region max='2' timeout='0'></dl-toast-region>");
  r.show({ message: "one" }); r.show({ message: "two" }); r.show({ message: "three" });
  await new Promise(x => setTimeout(x, 400));
  assert.equal(r.toasts.length, 2);
  assert.deepEqual(r.toasts.map(t => t.textContent), ["two", "three"]);
  r.clear();
  await new Promise(x => setTimeout(x, 400));
  assert.equal(r.toasts.length, 0);
  cleanup();
});
test("toast-region: an action button runs its callback and closes the toast; messages are plain text", async () => {
  const r = mount<Region>("<dl-toast-region timeout='0'></dl-toast-region>");
  let ran = 0;
  const t = r.show({ message: "<b>no html</b>", action: { label: "Retry", run: () => { ran++; } } });
  assert.equal(t.querySelector("b"), null);
  const btn = t.querySelector<HTMLElement>("[slot=action]")!;
  assert.equal(btn.textContent, "Retry");
  btn.click();
  await new Promise(x => setTimeout(x, 400));
  assert.equal(ran, 1);
  assert.equal(t.isConnected, false);
  cleanup();
});
