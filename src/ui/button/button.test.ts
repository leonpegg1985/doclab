import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, click, inner, mount, press } from "../testing";
import "./index";

test("a button shows its label, and clicking it clicks", () => {
  const b = mount("<dl-button>Save</dl-button>");
  let n = 0; b.addEventListener("click", () => n++);
  click(inner(b, "button"));
  assert.equal(n, 1);
  assert.equal(b.textContent, "Save");
  cleanup();
});
test("disabled blocks clicks that reach listeners on the element", () => {
  const b = mount("<dl-button disabled>Save</dl-button>");
  let n = 0; b.addEventListener("click", () => n++);
  click(inner(b, "button"));
  assert.equal(inner<HTMLButtonElement>(b, "button").disabled, true);
  assert.equal(n, 0);
  cleanup();
});
test("the disabled property and attribute stay together; type is normalised", () => {
  const b = mount<HTMLElement & { disabled: boolean; type: string }>("<dl-button type='nonsense'>x</dl-button>");
  assert.equal(b.type, "button");
  b.disabled = true; assert.equal(b.hasAttribute("disabled"), true); assert.equal(inner<HTMLButtonElement>(b, "button").disabled, true);
  b.setAttribute("type", "submit"); assert.equal(b.type, "submit");
  cleanup();
});
test("a submit button submits the form around it, a reset button resets it", () => {
  const f = mount<HTMLFormElement>("<form><input name='a' value='1' required><dl-button type='submit'>go</dl-button><dl-button type='reset'>undo</dl-button></form>");
  const [go, undo] = [...f.querySelectorAll("dl-button")] as HTMLElement[];
  const input = f.querySelector("input")!;
  const sent: string[] = [];
  f.addEventListener("submit", e => { e.preventDefault(); sent.push("submit"); });
  click(inner(go!, "button"));
  assert.deepEqual(sent, ["submit"]);
  input.value = "changed";
  click(inner(undo!, "button"));
  assert.equal(input.value, "1");
  cleanup();
});
test("the keyboard activates the inner button (Enter and Space)", () => {
  const b = mount("<dl-button>x</dl-button>");
  let n = 0; b.addEventListener("click", () => n++);
  press(inner(b, "button"), "Enter"); press(inner(b, "button"), " ");
  assert.equal(n, 2);
  cleanup();
});
test("focus() on the element focuses the inner button (delegatesFocus)", () => {
  const b = mount("<dl-button>x</dl-button>");
  b.focus();
  assert.equal(document.activeElement, b);
  assert.equal(b.shadowRoot!.activeElement, inner(b, "button"));
  cleanup();
});
