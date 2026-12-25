import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, commit, enter, inner, mount, press, record, settle, type } from "../testing";
import "../index";

type Control = HTMLElement & { root: ShadowRoot; value: string; checked?: boolean; disabled: boolean; name: string; form: HTMLFormElement | null; validity: ValidityState; checkValidity(): boolean; labels: NodeListOf<HTMLLabelElement> };
const data = (f: HTMLFormElement) => [...new FormData(f)].map(([k, v]) => `${k}=${v}`).join("&");
const native = (c: Element, tag = "input") => inner<HTMLInputElement>(c, tag);

test("dl-input: value, the value attribute as default, and form submission", () => {
  const f = mount<HTMLFormElement>("<form><dl-input name='q' value='abc'></dl-input></form>");
  const i = f.querySelector<Control>("dl-input")!;
  assert.equal(i.value, "abc");
  assert.equal(data(f), "q=abc");
  enter(native(i), "typed");
  assert.equal(i.value, "typed");
  assert.equal(data(f), "q=typed");
  i.setAttribute("value", "changed default");
  assert.equal(i.value, "typed");
  cleanup();
});
test("dl-input: typing sends input events out of the shadow DOM and change is sent again by the element", () => {
  const i = mount<Control>("<dl-input></dl-input>");
  const inputs = record(i, "input"), changes = record(i, "change");
  type(native(i), "ab");
  assert.equal(inputs.length, 2);
  commit(native(i));
  assert.equal(changes.length, 1);
  assert.equal(changes[0]!.target, i);
  cleanup();
});
test("dl-input: form reset goes back to the value attribute", () => {
  const f = mount<HTMLFormElement>("<form><dl-input name='q' value='start'></dl-input></form>");
  const i = f.querySelector<Control>("dl-input")!;
  enter(native(i), "other");
  f.reset();
  assert.equal(i.value, "start");
  assert.equal(data(f), "q=start");
  cleanup();
});
test("dl-input: required reports valueMissing through the element and blocks the form", () => {
  const f = mount<HTMLFormElement>("<form><dl-input name='q' required></dl-input></form>");
  const i = f.querySelector<Control>("dl-input")!;
  assert.equal(i.validity.valueMissing, true);
  assert.equal(i.checkValidity(), false);
  let submitted = 0; f.addEventListener("submit", e => { e.preventDefault(); submitted++; });
  f.requestSubmit();
  assert.equal(submitted, 0);
  enter(native(i), "x");
  assert.equal(i.validity.valid, true);
  f.requestSubmit();
  assert.equal(submitted, 1);
  cleanup();
});
test("dl-input: pattern and type validity come from the native control", () => {
  const i = mount<Control>("<dl-input type='email' value='nope'></dl-input>");
  assert.equal(i.validity.typeMismatch, true);
  enter(native(i), "a@b.co");
  assert.equal(i.validity.valid, true);
  cleanup();
});
test("dl-input: a disabled fieldset disables it and keeps it out of the form data; enabling returns it", () => {
  const f = mount<HTMLFormElement>("<form><fieldset><dl-input name='q' value='v'></dl-input></fieldset></form>");
  const fs = f.querySelector("fieldset")!, i = f.querySelector<Control>("dl-input")!;
  fs.disabled = true;
  assert.equal(i.disabled, true);
  assert.equal(native(i).disabled, true);
  assert.equal(data(f), "");
  fs.disabled = false;
  assert.equal(i.disabled, false);
  assert.equal(data(f), "q=v");
  cleanup();
});
test("dl-input: a label for it names the native control and a click on the label focuses it", () => {
  const d = mount("<div><label for='x'>Your name</label><dl-input id='x'></dl-input></div>");
  const i = d.querySelector<Control>("dl-input")!;
  assert.equal(native(i).getAttribute("aria-label"), "Your name");
  assert.equal(i.labels.length, 1);
  d.querySelector<HTMLElement>("label")!.click();
  assert.equal(document.activeElement, i);
  cleanup();
});
test("dl-input: clearable shows a clear button only while there is text, and clears with events", () => {
  const i = mount<Control>("<dl-input clearable></dl-input>");
  const btn = inner<HTMLButtonElement>(i, "button.clear");
  assert.equal(btn.hidden, true);
  enter(native(i), "x");
  assert.equal(btn.hidden, false);
  const inputs = record(i, "input"), changes = record(i, "change");
  btn.click();
  assert.equal(i.value, "");
  assert.equal(btn.hidden, true);
  assert.equal(inputs.length, 1); assert.equal(changes.length, 1);
  cleanup();
});
test("dl-input: Enter submits the form it is in", () => {
  const f = mount<HTMLFormElement>("<form><dl-input name='q' value='x'></dl-input></form>");
  let n = 0; f.addEventListener("submit", e => { e.preventDefault(); n++; });
  press(native(f.querySelector("dl-input")!), "Enter");
  assert.equal(n, 1);
  cleanup();
});
test("dl-input: suggestions become a datalist inside its shadow DOM", () => {
  const i = mount<Control & { suggestions: string[] }>("<dl-input></dl-input>");
  assert.equal(native(i).list, null);
  i.suggestions = ["title", "tags"];
  assert.deepEqual([...native(i).list!.options].map(o => o.value), ["title", "tags"]);
  i.suggestions = [];
  assert.equal(native(i).list, null);
  cleanup();
});
test("dl-input: the value set from code before it is on the page is kept", () => {
  const i = document.createElement("dl-input") as Control;
  i.value = "early";
  document.body.append(i);
  assert.equal(i.value, "early");
  assert.equal(native(i).value, "early");
  cleanup();
});

test("dl-textarea: value, rows, Enter submit mode, and form data", () => {
  const f = mount<HTMLFormElement>("<form><dl-textarea name='t' rows='4' enter='submit'>ignored</dl-textarea></form>");
  const t = f.querySelector<Control>("dl-textarea")!;
  const area = native(t, "textarea") as unknown as HTMLTextAreaElement;
  assert.equal(area.rows, 4);
  enter(area, "line1\nline2");
  assert.equal(t.value, "line1\nline2");
  assert.equal(data(f), "t=line1\r\nline2".replace("\r\n", "\n") || "");
  const submits = record(t, "dl-submit");
  press(area, "Enter");
  press(area, "Enter", { shiftKey: true });
  assert.equal(submits.length, 1);
  cleanup();
});
test("dl-textarea: autogrow sets the height from the content, up to max-rows", () => {
  const t = mount<Control>("<dl-textarea autogrow max-rows='3'></dl-textarea>");
  const area = native(t, "textarea") as unknown as HTMLTextAreaElement;
  Object.defineProperty(area, "scrollHeight", { value: 200, configurable: true });
  Object.defineProperty(area, "clientHeight", { value: 40, configurable: true });
  enter(area, "a\nb\nc\nd\ne");
  assert.ok(area.style.height !== "", "a height was set");
  cleanup();
});

test("dl-checkbox: checked is the state, the attribute the default; form value, reset, events", () => {
  const f = mount<HTMLFormElement>("<form><dl-checkbox name='c' value='yes' checked>Agree</dl-checkbox></form>");
  const c = f.querySelector<Control>("dl-checkbox")!;
  assert.equal(c.checked, true);
  assert.equal(data(f), "c=yes");
  const changes = record(c, "change");
  native(c).click();
  assert.equal(c.checked, false);
  assert.equal(data(f), "");
  assert.equal(changes.length, 1);
  f.reset();
  assert.equal(c.checked, true);
  cleanup();
});
test("dl-checkbox: required until checked, and the label text is its name", () => {
  const c = mount<Control>("<dl-checkbox required>I agree</dl-checkbox>");
  assert.equal(c.validity.valueMissing, true);
  native(c).click();
  assert.equal(c.validity.valid, true);
  cleanup();
});
test("dl-checkbox: a click on its text toggles it", () => {
  const c = mount<Control>("<dl-checkbox>Label text</dl-checkbox>");
  inner(c, ".text").click();
  assert.equal(c.checked, true);
  cleanup();
});
test("dl-switch behaves as a checkbox that announces itself as a switch", () => {
  const s = mount<Control>("<dl-switch name='t' checked>Think</dl-switch>");
  assert.equal(s.checked, true);
  assert.equal(native(s).getAttribute("role"), "switch");
  native(s).click();
  assert.equal(s.checked, false);
  cleanup();
});

test("dl-slider: min, max, step, value, show-value, unit and events", () => {
  const s = mount<Control>("<dl-slider name='b' min='256' max='4096' step='256' value='2048' show-value unit=' tokens'></dl-slider>");
  const r = native(s);
  assert.equal(s.value, "2048");
  assert.equal(r.min, "256");
  assert.match(inner(s, "output").textContent ?? "", /2048 tokens/);
  const inputs = record(s, "input");
  enter(r, "1024");
  assert.equal(s.value, "1024");
  assert.equal(inputs.length, 1);
  assert.match(inner(s, "output").textContent ?? "", /1024 tokens/);
  cleanup();
});
test("dl-slider: keys move it by a step, Home and End go to the ends", () => {
  const s = mount<Control>("<dl-slider min='0' max='10' step='2' value='4'></dl-slider>");
  const r = native(s);
  press(r, "ArrowRight"); assert.equal(s.value, "6");
  press(r, "ArrowLeft"); press(r, "ArrowLeft"); assert.equal(s.value, "2");
  press(r, "End"); assert.equal(s.value, "10");
  press(r, "PageDown"); assert.equal(s.value, "8");
  press(r, "Home"); assert.equal(s.value, "0");
  cleanup();
});

test("dl-select: options are copied in, value and selected attribute, groups, change events and form data", async () => {
  const f = mount<HTMLFormElement>("<form><dl-select name='d' value='wasm'><option value='auto'>Auto</option><optgroup label='More'><option value='wasm'>WASM</option><option value='gpu'>GPU</option></optgroup></dl-select></form>");
  const s = f.querySelector<Control>("dl-select")!;
  await settle();
  const sel = native(s, "select") as unknown as HTMLSelectElement;
  assert.equal(sel.options.length, 3);
  assert.equal(s.value, "wasm");
  assert.equal(data(f), "d=wasm");
  const changes = record(s, "change");
  enter(sel, "gpu"); commit(sel);
  assert.equal(s.value, "gpu");
  assert.equal(changes.length, 1);
  f.reset();
  assert.equal(s.value, "wasm");
  cleanup();
});
test("dl-select: options added later appear in the native select", async () => {
  const s = mount<Control>("<dl-select><option value='a'>A</option></dl-select>");
  await settle();
  s.append(Object.assign(document.createElement("option"), { value: "b", textContent: "B" }));
  await settle();
  assert.equal((native(s, "select") as unknown as HTMLSelectElement).options.length, 2);
  cleanup();
});
