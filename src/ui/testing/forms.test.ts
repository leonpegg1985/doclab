import "./setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, commit, enter, mount, press, settle, type } from "./index";

const el = <T extends HTMLElement = HTMLElement>(html: string) => mount<T>(html);
const names = (f: FormData) => [...f].map(([k, v]) => `${k}=${typeof v === "string" ? v : "(file)"}`).join("&");

test("input: value, default value, dirty value, and the value attribute only sets the default", () => {
  const i = el<HTMLInputElement>('<input value="a">');
  assert.equal(i.value, "a");
  i.value = "b";
  i.setAttribute("value", "c");
  assert.equal(i.value, "b");
  assert.equal(i.defaultValue, "c");
  cleanup();
});
test("input: types are normalised, and text types lose line breaks", () => {
  const i = el<HTMLInputElement>('<input type="WEIRD">');
  assert.equal(i.type, "text");
  i.value = "a\nb";
  assert.equal(i.value, "ab");
  cleanup();
});
test("input: number sanitises, valueAsNumber, stepUp and stepDown respect min and max", () => {
  const i = el<HTMLInputElement>('<input type="number" min="0" max="5" step="2">');
  i.value = "abc";
  assert.equal(i.value, "");
  i.value = "3.5";
  assert.equal(i.valueAsNumber, 3.5);
  i.value = "4";
  i.stepUp(); assert.equal(i.value, "5");
  i.stepDown(5); assert.equal(i.value, "0");
  cleanup();
});
test("input: range clamps and snaps to its step, and defaults to the middle (rounded up to a step)", () => {
  const r = el<HTMLInputElement>('<input type="range" min="256" max="4096" step="256">');
  assert.equal(r.value, "2304");
  r.value = "100"; assert.equal(r.value, "256");
  r.value = "1000"; assert.equal(r.value, "1024");
  r.value = "99999"; assert.equal(r.value, "4096");
  cleanup();
});
test("input: date types accept only valid dates", () => {
  const d = el<HTMLInputElement>('<input type="date">');
  d.value = "2026-02-30"; assert.equal(d.value, "");
  d.value = "2026-12-25"; assert.equal(d.value, "2026-12-25");
  assert.equal(d.valueAsDate?.toISOString().slice(0, 10), "2026-12-25");
  const t = el<HTMLInputElement>('<input type="datetime-local">');
  t.value = "2026-12-25 10:30"; assert.equal(t.value, "2026-12-25T10:30");
  cleanup();
});
test("input: checkbox toggles on click, sends input then change, and a prevented click is undone", () => {
  const c = el<HTMLInputElement>('<input type="checkbox">');
  const seen: string[] = [];
  for (const t of ["click", "input", "change"]) c.addEventListener(t, () => seen.push(t + ":" + c.checked));
  c.click();
  assert.deepEqual(seen, ["click:true", "input:true", "change:true"]);
  const stop = (e: Event) => e.preventDefault();
  c.addEventListener("click", stop);
  seen.length = 0; c.click();
  assert.equal(c.checked, true);
  assert.deepEqual(seen, ["click:false"].map(() => "click:false"));
  c.removeEventListener("click", stop);
  cleanup();
});
test("input: radios in a group are exclusive, per form", () => {
  const f = el("<div><form><input type='radio' name='r' id='a'><input type='radio' name='r' id='b'></form><input type='radio' name='r' id='c'></div>");
  const a = f.querySelector<HTMLInputElement>("#a")!, b = f.querySelector<HTMLInputElement>("#b")!, c = f.querySelector<HTMLInputElement>("#c")!;
  a.click(); b.click(); c.click();
  assert.deepEqual([a.checked, b.checked, c.checked], [false, true, true]);
  cleanup();
});
test("input: Space on a checkbox and Enter on a button click them (the press helper)", () => {
  const c = el<HTMLInputElement>('<input type="checkbox">');
  press(c, " ");
  assert.equal(c.checked, true);
  let n = 0;
  const b = el("<button>x</button>"); b.addEventListener("click", () => n++);
  press(b, "Enter"); press(b, " ");
  assert.equal(n, 2);
  cleanup();
});
test("input: selection and setRangeText", () => {
  const i = el<HTMLInputElement>('<input value="hello">');
  assert.equal(i.selectionStart, 5);
  i.setSelectionRange(1, 3);
  i.setRangeText("EY", 1, 3, "end");
  assert.equal(i.value, "hEYlo");
  assert.equal(i.selectionStart, 3);
  i.select();
  assert.deepEqual([i.selectionStart, i.selectionEnd], [0, 5]);
  cleanup();
});
test("input: typing helper sends one input event per character", () => {
  const i = el<HTMLInputElement>("<input>");
  let n = 0; i.addEventListener("input", () => n++);
  type(i, "abc");
  assert.equal(i.value, "abc"); assert.equal(n, 3);
  assert.equal(document.activeElement, i);
  cleanup();
});
test("input: the list property finds the datalist in the same tree", () => {
  const d = el("<div><input list='k'><datalist id='k'><option value='a'><option value='b'></datalist></div>");
  assert.equal(d.querySelector<HTMLInputElement>("input")!.list?.options.length, 2);
  cleanup();
});
test("input: file inputs hold files and report a fake path", () => {
  const i = el<HTMLInputElement>('<input type="file" multiple>');
  assert.equal(i.files!.length, 0);
  (i as unknown as { _chooseFiles(f: File[]): void })._chooseFiles([new File(["x"], "a.txt"), new File(["y"], "b.txt")]);
  assert.equal(i.files!.length, 2);
  assert.equal(i.value, "C:\\fakepath\\a.txt");
  assert.throws(() => { i.value = "x"; }, /filename/);
  i.value = ""; assert.equal(i.files!.length, 0);
  cleanup();
});

/* validation */
test("validity: required, pattern, email, url, range, step", () => {
  const f = el("<form><input id='r' required><input id='p' pattern='[a-z]+'><input id='e' type='email'><input id='u' type='url'><input id='n' type='number' min='1' max='3' step='2'></form>");
  const g = (id: string) => f.querySelector<HTMLInputElement>("#" + id)!;
  assert.equal(g("r").validity.valueMissing, true);
  g("r").value = "x"; assert.equal(g("r").validity.valid, true);
  g("p").value = "ABC"; assert.equal(g("p").validity.patternMismatch, true);
  g("p").value = "abc"; assert.equal(g("p").validity.valid, true);
  g("e").value = "nope"; assert.equal(g("e").validity.typeMismatch, true);
  g("e").value = "a@b.co"; assert.equal(g("e").validity.valid, true);
  g("u").value = "x"; assert.equal(g("u").validity.typeMismatch, true);
  g("u").value = "https://x.org"; assert.equal(g("u").validity.valid, true);
  g("n").value = "0"; assert.equal(g("n").validity.rangeUnderflow, true);
  g("n").value = "4"; assert.equal(g("n").validity.rangeOverflow, true);
  g("n").value = "2"; assert.equal(g("n").validity.stepMismatch, true);
  g("n").value = "3"; assert.equal(g("n").validity.valid, true);
  cleanup();
});
test("validity: minlength and maxlength only count after the user has edited", () => {
  const i = el<HTMLInputElement>('<input minlength="3" maxlength="5" value="x">');
  assert.equal(i.validity.valid, true);
  type(i, "yyyyyy"); assert.equal(i.validity.tooLong, true);
  i.value = "ab"; assert.equal(i.validity.tooShort, true);
  cleanup();
});
test("validity: custom validity, checkValidity sends a cancelable invalid event, readonly and disabled are exempt", () => {
  const i = el<HTMLInputElement>("<input>");
  let invalid = 0; i.addEventListener("invalid", () => invalid++);
  i.setCustomValidity("bad");
  assert.equal(i.validity.customError, true);
  assert.equal(i.validationMessage, "bad");
  assert.equal(i.checkValidity(), false);
  assert.equal(invalid, 1);
  i.setCustomValidity("");
  assert.equal(i.checkValidity(), true);
  const r = el<HTMLInputElement>("<input required readonly>");
  assert.equal(r.willValidate, false);
  assert.equal(r.checkValidity(), true);
  cleanup();
});
test("validity: checkbox required, select required, textarea required", () => {
  const f = el("<form><input type='checkbox' id='c' required><select id='s' required><option value=''>pick</option><option>a</option></select><textarea id='t' required></textarea></form>");
  const c = f.querySelector<HTMLInputElement>("#c")!, s = f.querySelector<HTMLSelectElement>("#s")!, t = f.querySelector<HTMLTextAreaElement>("#t")!;
  assert.deepEqual([c.validity.valueMissing, s.validity.valueMissing, t.validity.valueMissing], [true, true, true]);
  c.click(); s.value = "a"; t.value = "x";
  assert.deepEqual([c.validity.valid, s.validity.valid, t.validity.valid], [true, true, true]);
  cleanup();
});

/* textarea and select */
test("textarea: text content is the default value, value is dirty after setting, newlines are normalised", () => {
  const t = el<HTMLTextAreaElement>("<textarea>a\r\nb</textarea>");
  assert.equal(t.value, "a\nb");
  t.value = "x\r\ny";
  assert.equal(t.value, "x\ny");
  assert.equal(t.defaultValue, "a\r\nb");
  assert.equal(t.textLength, 3);
  cleanup();
});
test("select: the first option is selected by default, value and selectedIndex agree, setting value picks the matching option", () => {
  const s = el<HTMLSelectElement>("<select><option value='a'>A</option><option value='b' selected>B</option><option value='c'>C</option></select>");
  assert.equal(s.value, "b"); assert.equal(s.selectedIndex, 1);
  s.value = "c"; assert.equal(s.selectedIndex, 2);
  s.value = "zzz"; assert.equal(s.selectedIndex, -1); assert.equal(s.value, "");
  s.selectedIndex = 0; assert.equal(s.value, "a");
  const d = el<HTMLSelectElement>("<select><option>x</option><option>y</option></select>");
  assert.equal(d.value, "x");
  cleanup();
});
test("select: options added later take part, multiple selects keep several, option text and value", () => {
  const s = el<HTMLSelectElement>("<select multiple></select>");
  s.innerHTML = "<option value='1' selected>one</option><option selected>two  words</option><option>three</option>";
  assert.deepEqual([...s.selectedOptions].map(o => o.value), ["1", "two words"]);
  assert.equal(s.options[1]!.text, "two words");
  s.add(new Option("four", "4"), 0);
  assert.equal(s.options[0]!.value, "4");
  cleanup();
});

/* forms */
test("form: elements, FormData, checkboxes and radios only when checked, disabled skipped, submitter included", () => {
  const f = el<HTMLFormElement>("<form><input name='a' value='1'><input name='b' type='checkbox' checked value='x'><input name='c' type='checkbox'><input name='d' disabled value='no'><select name='s'><option value='1'>a</option><option value='2' selected>b</option></select><textarea name='t'>hi</textarea><button name='go' value='y'>go</button><input type='submit' name='sub' value='S'></form>");
  assert.equal(f.elements.length, 8);
  assert.equal(names(new FormData(f)), "a=1&b=x&s=2&t=hi");
  assert.equal(names(new FormData(f, f.querySelector("button")!)), "a=1&b=x&s=2&t=hi&go=y");
  cleanup();
});
test("form: requestSubmit validates first, sends a cancelable submit event, and counts a submission when not prevented", () => {
  const f = el<HTMLFormElement>("<form><input name='a' required><button id='go'>go</button></form>");
  const events: string[] = [];
  f.addEventListener("submit", e => { events.push("submit"); e.preventDefault(); });
  const a = f.querySelector<HTMLInputElement>("input")!;
  a.addEventListener("invalid", () => events.push("invalid"));
  f.requestSubmit();
  assert.deepEqual(events, ["invalid"]);
  assert.equal(document.activeElement, a);
  a.value = "x";
  f.querySelector<HTMLElement>("#go")!.click();
  assert.deepEqual(events, ["invalid", "submit"]);
  assert.equal(f.submissions, 0);
  const g = el<HTMLFormElement>("<form><input name='k'></form>");
  g.requestSubmit();
  assert.equal(g.submissions, 1);
  const h = el<HTMLFormElement>("<form novalidate><input required></form>");
  h.requestSubmit(); assert.equal(h.submissions, 1);
  cleanup();
});
test("form: reset restores defaults and sends a cancelable reset event", () => {
  const f = el<HTMLFormElement>("<form><input name='a' value='1'><input type='checkbox' name='c' checked><textarea name='t'>t</textarea><select name='s'><option>a</option><option selected>b</option></select></form>");
  const [a, c, t, s] = ["input", "[type=checkbox]", "textarea", "select"].map(q => f.querySelector(q)) as [HTMLInputElement, HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement];
  a.value = "2"; c.checked = false; t.value = "z"; s.selectedIndex = 0;
  let prevent = true;
  f.addEventListener("reset", e => { if (prevent) e.preventDefault(); });
  f.reset();
  assert.equal(a.value, "2");
  prevent = false; f.reset();
  assert.deepEqual([a.value, c.checked, t.value, s.value], ["1", true, "t", "b"]);
  cleanup();
});
test("form: a control outside the form belongs to it through the form attribute", () => {
  const d = el("<div><form id='f'></form><input name='x' value='1' form='f'></div>");
  assert.equal(new FormData(d.querySelector("form")!).get("x"), "1");
  assert.equal(d.querySelector<HTMLInputElement>("input")!.form, d.querySelector("form"));
  cleanup();
});
test("fieldset disabled disables the controls inside it, except those in its first legend", () => {
  const f = el("<fieldset disabled><legend><input id='in'></legend><input id='out'></fieldset>");
  assert.equal(f.querySelector<HTMLInputElement>("#out")!.matches(":disabled"), true);
  assert.equal(f.querySelector<HTMLInputElement>("#in")!.matches(":disabled"), false);
  cleanup();
});
test("label: a click on the label focuses and clicks its control, by for or by nesting", () => {
  const d = el("<div><label id='l1' for='c'>one</label><input id='c' type='checkbox'><label id='l2'><input id='n' type='checkbox'> two <span id='sp'>x</span></label></div>");
  d.querySelector<HTMLElement>("#l1")!.click();
  assert.equal(d.querySelector<HTMLInputElement>("#c")!.checked, true);
  d.querySelector<HTMLElement>("#sp")!.click();
  assert.equal(d.querySelector<HTMLInputElement>("#n")!.checked, true);
  assert.equal(d.querySelector<HTMLInputElement>("#c")!.labels?.[0]?.id, "l1");
  cleanup();
});

/* form-associated custom elements */
test("custom form controls: setFormValue goes into FormData, setValidity makes the form invalid, callbacks run on reset and disabled", async () => {
  const log: string[] = [];
  class Field extends HTMLElement {
    static formAssociated = true;
    internals = this.attachInternals();
    formResetCallback() { log.push("reset"); }
    formDisabledCallback(d: boolean) { log.push("disabled:" + d); }
  }
  customElements.define("x-field", Field);
  const f = el<HTMLFormElement>("<form><x-field name='k'></x-field><fieldset id='fs'><x-field name='j'></x-field></fieldset></form>");
  const [k, j] = [...f.querySelectorAll<Field>("x-field")] as [Field, Field];
  k.internals.setFormValue("v1"); j.internals.setFormValue("v2");
  assert.equal(names(new FormData(f)), "k=v1&j=v2");
  assert.equal(k.internals.form, f);
  k.internals.setValidity({ valueMissing: true }, "needed");
  assert.equal(k.internals.validity.valueMissing, true);
  assert.equal(k.internals.validationMessage, "needed");
  assert.equal(f.checkValidity(), false);
  assert.throws(() => k.internals.setValidity({ valueMissing: true }), /second argument/);
  k.internals.setValidity({});
  assert.equal(f.checkValidity(), true);
  f.reset();
  assert.deepEqual(log.filter(x => x === "reset").length, 2);
  f.querySelector("#fs")!.setAttribute("disabled", "");
  assert.deepEqual(log.filter(x => x.startsWith("disabled")), ["disabled:true"]);
  assert.equal(names(new FormData(f)), "k=v1");
  f.querySelector("#fs")!.removeAttribute("disabled");
  k.setAttribute("disabled", "");
  assert.deepEqual(log.filter(x => x.startsWith("disabled")), ["disabled:true", "disabled:false", "disabled:true"]);
  await settle();
  cleanup();
});
test("custom form controls: labels point at the element, and attachInternals is allowed once", () => {
  class Lab extends HTMLElement { static formAssociated = true; i = this.attachInternals(); }
  customElements.define("x-lab", Lab);
  const d = el("<div><label for='x'>Name</label><x-lab id='x'></x-lab></div>");
  const lab = d.querySelector<Lab>("x-lab")!;
  assert.equal(lab.i.labels.length, 1);
  assert.equal(lab.i.labels[0]!.textContent, "Name");
  assert.throws(() => lab.attachInternals(), /already attached/);
  cleanup();
});
test("enter() replaces a value with one input event and marks it user-edited", () => {
  const i = el<HTMLInputElement>('<input maxlength="2">');
  let n = 0; i.addEventListener("input", () => n++);
  enter(i, "abc"); commit(i);
  assert.equal(n, 1);
  assert.equal(i.validity.tooLong, true);
  cleanup();
});
