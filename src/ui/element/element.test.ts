import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, mount, record, settle } from "../testing";
import { DlElement } from "./index";

const log: string[] = [];
class Probe extends DlElement {
  static override tag = "dl-probe-element";
  static override html = '<p class="p"><slot></slot></p>';
  static override css = ".p { color: red; }";
  static override observed = ["label", "count"] as const;
  override ready(): void { log.push("ready"); }
  override update(): void { log.push(`update ${this.str("label")}`); }
  override connected(): void { log.push("connected"); }
  override disconnected(): void { log.push("disconnected"); }
}
Probe.define();

test("lifecycle: ready once, then update, then connected; again on every connect without ready", () => {
  log.length = 0;
  const p = mount<Probe>('<dl-probe-element label="a">x</dl-probe-element>');
  assert.deepEqual(log, ["ready", "update a", "connected"]);
  assert.equal(p.rendered, true);
  p.remove();
  assert.deepEqual(log.slice(3), ["disconnected"]);
  document.body.append(p);
  assert.deepEqual(log.slice(4), ["update a", "connected"]);
  cleanup();
});
test("an observed attribute change updates; an unobserved one does not", () => {
  const p = mount<Probe>("<dl-probe-element></dl-probe-element>");
  log.length = 0;
  p.setAttribute("label", "b"); p.setAttribute("other", "c"); p.setAttribute("label", "b");
  assert.deepEqual(log, ["update b"]);
  cleanup();
});
test("the template is rendered into the shadow root with the styles adopted before it", () => {
  const p = mount<Probe>("<dl-probe-element>t</dl-probe-element>");
  assert.equal(p.root.querySelector("p.p")?.localName, "p");
  assert.equal(p.root.adoptedStyleSheets.length, 2);
  assert.match((p.root.adoptedStyleSheets[1] as unknown as { cssText: string }).cssText, /color: red/);
  assert.equal(p.$("slot").localName, "slot");
  assert.throws(() => p.$(".missing"), /no ".missing"/);
  assert.equal(p.$$("p").length, 1);
  cleanup();
});
test("attribute helpers: bool, str, num and their setters", () => {
  const p = mount<Probe>("<dl-probe-element count='x'></dl-probe-element>");
  assert.equal(p.bool("hidden"), false);
  p.setBool("hidden", true); assert.equal(p.hasAttribute("hidden"), true);
  assert.equal(p.str("nope", "dflt"), "dflt");
  p.setStr("label", "v"); assert.equal(p.str("label"), "v");
  p.setStr("label", null); assert.equal(p.hasAttribute("label"), false);
  assert.equal(p.num("count", 7), 7);
  p.setAttribute("count", "12"); assert.equal(p.num("count"), 12);
  cleanup();
});
test("emit sends a bubbling, composed CustomEvent and reports preventDefault", () => {
  const p = mount<Probe>("<dl-probe-element></dl-probe-element>");
  const seen = record(document.body, "dl-x");
  assert.equal(p.emit("dl-x", { n: 1 }), true);
  assert.equal((seen[0] as CustomEvent).detail.n, 1);
  p.addEventListener("dl-y", e => e.preventDefault());
  assert.equal(p.emit("dl-y", undefined, { cancelable: true }), false);
  cleanup();
});
test("signal is aborted when the element leaves the page, so document listeners go away", () => {
  const p = mount<Probe>("<dl-probe-element></dl-probe-element>");
  let n = 0;
  document.addEventListener("tick", () => n++, { signal: p.signal });
  document.dispatchEvent(new Event("tick"));
  p.remove();
  document.dispatchEvent(new Event("tick"));
  assert.equal(n, 1);
  assert.equal(p.signal.aborted, false);
  cleanup();
});
test("define is harmless when called again", async () => {
  Probe.define();
  assert.equal(customElements.get("dl-probe-element"), Probe);
  await settle();
});
