import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipboard, cleanup, inner, mount, record, settle } from "../testing";
import "../index";

type Code = HTMLElement & { root: ShadowRoot; code: string; copy(): Promise<boolean> };

test("code-block: the element's text is the code, shown exactly and never as HTML", () => {
  const c = mount<Code>("<dl-code-block language='html'>&lt;b&gt;x&lt;/b&gt;</dl-code-block>");
  assert.equal(c.code, "<b>x</b>");
  assert.equal(inner(c, "pre code").textContent, "<b>x</b>");
  assert.equal(inner(c, "pre code").querySelector("b"), null);
  assert.equal(inner(c, ".lang").textContent, "html");
  cleanup();
});
test("code-block: the code property can be set again and again (streaming)", () => {
  const c = mount<Code>("<dl-code-block language='js'></dl-code-block>");
  c.code = "let a"; c.code = "let a = 1;";
  assert.equal(inner(c, "pre code").textContent, "let a = 1;");
  cleanup();
});
test("code-block: known languages are coloured with token spans, no-highlight keeps plain text", () => {
  const c = mount<Code>("<dl-code-block language='js'>const x = 'a'; // c</dl-code-block>");
  assert.ok(inner(c, "pre code").querySelectorAll("span").length >= 3);
  assert.equal(inner(c, "pre code").textContent, "const x = 'a'; // c");
  const p = mount<Code>("<dl-code-block language='js' no-highlight>const x = 1;</dl-code-block>");
  assert.equal(inner(p, "pre code").querySelectorAll("span").length, 0);
  cleanup();
});
test("code-block: copy puts the code on the clipboard, shows a check, and sends dl-copy", async () => {
  const c = mount<Code>("<dl-code-block>line 1\nline 2</dl-code-block>");
  const copies = record(c, "dl-copy");
  assert.equal(await c.copy(), true);
  assert.equal(clipboard.text, "line 1\nline 2");
  assert.deepEqual((copies[0] as CustomEvent).detail, { ok: true });
  assert.equal(inner(c, "dl-icon-button").getAttribute("icon"), "check");
  cleanup();
});
test("code-block: a refused clipboard gives dl-copy with ok false and no check", async () => {
  const c = mount<Code>("<dl-code-block>x</dl-code-block>");
  clipboard.fail = true;
  const copies = record(c, "dl-copy");
  assert.equal(await c.copy(), false);
  assert.deepEqual((copies[0] as CustomEvent).detail, { ok: false });
  assert.equal(inner(c, "dl-icon-button").getAttribute("icon"), "copy");
  clipboard.fail = false;
  await settle();
  cleanup();
});
test("code-block: no-copy hides the button and, with no label, the whole bar", () => {
  const c = mount<Code>("<dl-code-block no-copy>x</dl-code-block>");
  assert.equal(inner(c, ".bar").hidden, true);
  const d = mount<Code>("<dl-code-block no-copy filename='a.js'>x</dl-code-block>");
  assert.equal(inner(d, ".bar").hidden, false);
  cleanup();
});
