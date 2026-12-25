// @ts-nocheck  (an emulator of browser classes: it is checked by running it, see ../dom.test.ts)
// Form controls: ValidityState, ElementInternals, FormData, and the elements input, textarea, select, option, button, form, label, fieldset, datalist.
import { Event, InputEvent, SubmitEvent } from "./events.ts";
import { Element, HTMLElement, NodeList, hooks, state, tagClasses } from "./nodes.ts";
import { matches, queryAll } from "./selectors.ts";

const dom = (message, name) => new DOMException(message, name);
const FLAGS = ["valueMissing", "typeMismatch", "patternMismatch", "tooLong", "tooShort", "rangeUnderflow", "rangeOverflow", "stepMismatch", "badInput", "customError"];
const attr = (cls, prop, name = prop.toLowerCase(), kind = "string") => {
  Object.defineProperty(cls.prototype, prop, kind === "bool"
    ? { get() { return this.hasAttribute(name); }, set(v) { this.toggleAttribute(name, !!v); }, configurable: true }
    : kind === "long"
      ? { get() { const n = parseInt(this.getAttribute(name), 10); return Number.isFinite(n) ? n : -1; }, set(v) { this.setAttribute(name, String(v)); }, configurable: true }
      : { get() { return this.getAttribute(name) ?? ""; }, set(v) { this.setAttribute(name, String(v)); }, configurable: true });
};
const attrs = (cls, ...list) => list.forEach(([prop, name, kind]) => attr(cls, prop, name, kind));

/* ---------- validity ---------- */
export class ValidityState {
  constructor(source) { Object.defineProperty(this, "_source", { value: source }); }
  _flags() { return this._source(); }
  get valid() { return !FLAGS.some(f => this._flags()[f]); }
}
for (const f of FLAGS) Object.defineProperty(ValidityState.prototype, f, { get() { return !!this._flags()[f]; }, enumerable: true });

/* ---------- ElementInternals (for form-associated custom elements) ---------- */
export class CustomStateSet extends Set {}
export class ElementInternals {
  constructor(host) { Object.defineProperty(this, "_host", { value: host }); this._value = null; this._state = null; this._flags = {}; this._message = ""; this._anchor = null; this.states = new CustomStateSet(); this.role = null; this.ariaLabel = null; }
  get shadowRoot() { return this._host._shadow ?? null; }
  get form() { return formOwner(this._host); }
  get labels() { return labelsOf(this._host); }
  get validity() { return new ValidityState(() => this._flags); }
  get validationMessage() { return this._message; }
  get willValidate() { return this._host.constructor.formAssociated === true && !matches(this._host, ":disabled", null); }
  get validationAnchor() { return this._anchor; }
  setFormValue(value, stateValue) {
    if (!this._host.constructor.formAssociated) throw dom("Failed to execute 'setFormValue' on 'ElementInternals': The target element is not a form-associated custom element.", "NotSupportedError");
    this._value = value ?? null; this._state = stateValue === undefined ? this._value : stateValue;
  }
  setValidity(flags = {}, message, anchor) {
    if (!this._host.constructor.formAssociated) throw dom("Failed to execute 'setValidity' on 'ElementInternals': The target element is not a form-associated custom element.", "NotSupportedError");
    const set = {}; let any = false;
    for (const f of FLAGS) if (flags[f]) { set[f] = true; any = true; }
    if (any && !message) throw new TypeError("Failed to execute 'setValidity' on 'ElementInternals': The second argument should not be empty if one or more flags in the first argument are true.");
    this._flags = set; this._message = any ? String(message) : ""; this._anchor = any ? anchor ?? null : null;
  }
  checkValidity() { return check(this._host, this.willValidate, this._flags); }
  reportValidity() { const ok = this.checkValidity(); if (!ok) (this._anchor ?? this._host).focus?.(); return ok; }
}
function check(el, will, flags) {
  const valid = !FLAGS.some(f => flags[f]);
  if (will && !valid) { el.dispatchEvent(new Event("invalid", { cancelable: true })); return false; }
  return true;
}
hooks.makeInternals = host => new ElementInternals(host);

/* ---------- finding the form and labels ---------- */
const isFormAssociated = el => el.nodeType === 1 && (/^(button|fieldset|input|object|output|select|textarea)$/.test(el.localName) || el.constructor.formAssociated === true);
export function formOwner(el) {
  const id = el.getAttribute("form");
  if (id !== null) { const f = el.getRootNode().getElementById?.(id) ?? null; return f?.localName === "form" ? f : null; }
  for (let p = el.parentElement; p; p = p.parentElement) if (p.localName === "form") return p;
  return null;
}
const LABELABLE = /^(button|input|meter|output|progress|select|textarea)$/;
const isLabelable = el => el.nodeType === 1 && ((LABELABLE.test(el.localName) && !(el.localName === "input" && el.type === "hidden")) || el.constructor.formAssociated === true);
export function labelsOf(el) {
  const root = el.getRootNode(), out = [];
  if (!root?.querySelectorAll) return NodeList.from(out);
  for (const l of queryAll(root, "label", null, false)) if (labelControl(l) === el) out.push(l);
  return NodeList.from(out);
}
function labelControl(label) {
  const f = label.getAttribute("for");
  if (f !== null) { const t = label.getRootNode().getElementById?.(f) ?? null; return t && isLabelable(t) ? t : null; }
  return queryAll(label, "*", null, false).find(isLabelable) ?? null;
}

/* ---------- FormData ---------- */
export class FormData {
  _list = [];
  constructor(form, submitter) { if (form) { if (form.localName !== "form") throw new TypeError("Failed to construct 'FormData': parameter 1 is not of type 'HTMLFormElement'."); this._list = entriesOf(form, submitter); } }
  append(name, value, filename) { this._list.push([String(name), norm(value, filename)]); }
  delete(name) { this._list = this._list.filter(e => e[0] !== String(name)); }
  get(name) { return this._list.find(e => e[0] === String(name))?.[1] ?? null; }
  getAll(name) { return this._list.filter(e => e[0] === String(name)).map(e => e[1]); }
  has(name) { return this._list.some(e => e[0] === String(name)); }
  set(name, value, filename) { const at = this._list.findIndex(e => e[0] === String(name)); const entry = [String(name), norm(value, filename)]; if (at < 0) this._list.push(entry); else { this._list[at] = entry; this._list = this._list.filter((e, i) => e[0] !== String(name) || i === at); } }
  forEach(fn, thisArg) { for (const [k, v] of this._list) fn.call(thisArg, v, k, this); }
  *entries() { for (const e of this._list) yield [e[0], e[1]]; }
  *keys() { for (const e of this._list) yield e[0]; }
  *values() { for (const e of this._list) yield e[1]; }
  [Symbol.iterator]() { return this.entries(); }
}
const norm = (v, filename) => (typeof v === "object" && v && typeof v.name === "string" && "size" in v ? v : String(v));
function entriesOf(form, submitter) {
  const out = [];
  for (const el of form.elements) {
    if (matches(el, ":disabled", null)) continue;
    const name = el.getAttribute("name");
    if (el.localName === "input") {
      const t = el.type;
      if (t === "image" || t === "reset" || t === "button") continue;
      if (t === "submit") { if (el === submitter && name) out.push([name, el.value]); continue; }
      if (!name) continue;
      if ((t === "checkbox" || t === "radio") && !el.checked) continue;
      if (t === "file") { const files = el.files; if (!files.length) out.push([name, new File([], "", { type: "application/octet-stream" })]); else for (const f of files) out.push([name, f]); continue; }
      out.push([name, el.value]);
    } else if (el.localName === "button") { if (el === submitter && name) out.push([name, el.value]); }
    else if (el.localName === "textarea") { if (name) out.push([name, el.value.replace(/\r?\n/g, "\r\n")]); }
    else if (el.localName === "select") { if (name) for (const o of el.selectedOptions) out.push([name, o.value]); }
    else if (el.constructor.formAssociated) {
      const v = el._internals?._value;
      if (v === null || v === undefined) continue;
      if (v instanceof FormData) { for (const [k, x] of v) out.push([k, x]); } else if (name) out.push([name, v]);
    }
  }
  return out;
}

/* ---------- custom elements that belong to a form: disabled callbacks ---------- */
function formDisabledOf(el) { return matches(el, ":disabled", null); }
function syncFormDisabled(el) {
  if (el._ce !== "custom" || !el.constructor.formAssociated) return;
  const now = formDisabledOf(el);
  if (now !== !!el._fd) { el._fd = now; el.formDisabledCallback?.(now); }
}
hooks.connected = (node, on) => {
  if (node.nodeType !== 1) return;
  if (on && node._ce === "custom") syncFormDisabled(node);
  if (on && node.localName === "option") node.parentElement && selectOf(node)?._fix?.();
};
hooks.upgraded = el => { if (el._connected) syncFormDisabled(el); };
const baseAttrHook = (el, name) => {
  if (name === "disabled") {
    if (el.localName === "fieldset") { for (const c of queryAll(el, "*", null, false)) syncFormDisabled(c); }
    else syncFormDisabled(el);
  }
};
hooks.attrHook = (el, name, old, value) => { baseAttrHook(el, name); el._attrReaction?.(name, old, value); };

/* ---------- what keys do to a native control (range inputs) ---------- */
hooks.keyDefault = (event, path) => {
  if (event.type !== "keydown" || event.ctrlKey || event.altKey || event.metaKey) return;
  const t = path[0]?.node;
  if (!t || t.localName !== "input" || t.type !== "range" || matches(t, ":disabled", null)) return;
  const min = t._min(), max = t._max(), step = t._step() || 1, page = Math.max(step, (max - min) / 10);
  const cur = t.valueAsNumber;
  const to = { ArrowRight: cur + step, ArrowUp: cur + step, ArrowLeft: cur - step, ArrowDown: cur - step, PageUp: cur + page, PageDown: cur - page, Home: min, End: max }[event.key];
  if (to === undefined) return;
  const before = t.value;
  t._setValue(String(to));
  if (t.value === before) return;
  t.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  t.dispatchEvent(new Event("change", { bubbles: true }));
};

/* ---------- the form ---------- */
export class HTMLFormElement extends HTMLElement {
  get elements() { return controlsOf(this); }
  get length() { return this.elements.length; }
  get noValidate() { return this.hasAttribute("novalidate"); } set noValidate(v) { this.toggleAttribute("novalidate", !!v); }
  get action() { return this.getAttribute("action") ?? ""; } set action(v) { this.setAttribute("action", v); }
  get method() { const m = (this.getAttribute("method") ?? "get").toLowerCase(); return ["get", "post", "dialog"].includes(m) ? m : "get"; } set method(v) { this.setAttribute("method", v); }
  get enctype() { return this.getAttribute("enctype") ?? "application/x-www-form-urlencoded"; } set enctype(v) { this.setAttribute("enctype", v); }
  get target() { return this.getAttribute("target") ?? ""; } set target(v) { this.setAttribute("target", v); }
  get name() { return this.getAttribute("name") ?? ""; } set name(v) { this.setAttribute("name", v); }
  get autocomplete() { return this.getAttribute("autocomplete") ?? "on"; } set autocomplete(v) { this.setAttribute("autocomplete", v); }
  /** Number of times the form was submitted without a listener calling preventDefault (there is no navigation here). */
  get submissions() { return this._submissions ?? 0; }
  submit() { this._submissions = (this._submissions ?? 0) + 1; }
  requestSubmit(submitter) {
    if (submitter) {
      if (!(submitter.localName === "button" || (submitter.localName === "input" && /^(submit|image)$/.test(submitter.type)))) throw new TypeError("Failed to execute 'requestSubmit' on 'HTMLFormElement': The specified element is not a submit button.");
      if (formOwner(submitter) !== this) throw dom("The specified element is not owned by this form element.", "NotFoundError");
    }
    this._trySubmit(submitter ?? null);
  }
  _trySubmit(submitter) {
    if (this._submitting) return;
    this._submitting = true;
    try {
      if (!this.noValidate && !submitter?.hasAttribute("formnovalidate") && !this.reportValidity()) return;
      const ok = this.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter }));
      if (ok) this.submit();
    } finally { this._submitting = false; }
  }
  reset() {
    if (!this.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }))) return;
    for (const el of this.elements) { if (el.localName !== "fieldset" && el._resetControl) el._resetControl(); else if (el._ce === "custom") el.formResetCallback?.(); }
  }
  checkValidity() { return this._validate(false); }
  reportValidity() { return this._validate(true); }
  _validate(report) {
    let first = null;
    for (const el of [...this.elements]) {
      const c = typeof el.checkValidity === "function" ? el : el._internals;
      if (!c || c.willValidate === false) continue;
      if (!c.checkValidity()) first ??= el;
    }
    if (first && report) first.focus?.();
    return !first;
  }
}
function controlsOf(form) {
  const root = form.getRootNode();
  const list = queryAll(root, "*", null, false).filter(el => isFormAssociated(el) && !(el.localName === "input" && el.type === "image") && formOwner(el) === form);
  return Object.assign(NodeList.from(list), { namedItem(n) { return list.find(e => e.id === n || e.getAttribute("name") === n) ?? null; } });
}

/* ---------- selection helpers shared by input and textarea ---------- */
function textApi(cls) {
  Object.defineProperties(cls.prototype, {
    selectionStart: { get() { return this._sel()[0]; }, set(v) { const [, e] = this._sel(); this._selection = [Math.min(v, e), e]; }, configurable: true },
    selectionEnd: { get() { return this._sel()[1]; }, set(v) { const [s] = this._sel(); this._selection = [Math.min(s, v), v]; }, configurable: true },
    selectionDirection: { get() { return "none"; }, configurable: true },
  });
  cls.prototype._sel = function () { const len = this.value.length, s = this._selection; return s ? [Math.min(s[0], len), Math.min(s[1], len)] : [len, len]; };
  cls.prototype.select = function () { this._selection = [0, this.value.length]; this._doc._focused === this || this.focus(); this.dispatchEvent(new Event("select", { bubbles: true })); };
  cls.prototype.setSelectionRange = function (a, b) { this._selection = [Math.max(0, a), Math.max(a, Math.min(b, this.value.length))]; };
  cls.prototype.setRangeText = function (text, start, end, mode = "preserve") {
    const [s0, e0] = this._sel(); start ??= s0; end ??= e0;
    const v = this.value; this._setValue(v.slice(0, start) + text + v.slice(end));
    const at = start + text.length;
    this._selection = mode === "select" ? [start, at] : mode === "start" ? [start, start] : mode === "end" ? [at, at] : [s0 >= end ? s0 + text.length - (end - start) : s0, e0 >= end ? e0 + text.length - (end - start) : e0];
  };
}

/* ---------- input ---------- */
const INPUT_TYPES = new Set(["hidden", "text", "search", "tel", "url", "email", "password", "date", "month", "week", "time", "datetime-local", "number", "range", "color", "checkbox", "radio", "file", "submit", "image", "reset", "button"]);
const TEXTY = /^(text|search|tel|url|email|password)$/;
const WITH_RANGE = /^(number|range|date|month|week|time|datetime-local)$/;
const pad = (n, w = 2) => String(n).padStart(w, "0");
function parseDate(type, v) {
  let m;
  if (type === "date" && (m = /^(\d{4,})-(\d\d)-(\d\d)$/.exec(v))) { const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); const d = new Date(t); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : NaN; }
  if (type === "month" && (m = /^(\d{4,})-(\d\d)$/.exec(v))) return +m[2] >= 1 && +m[2] <= 12 ? (+m[1] - 1970) * 12 + (+m[2] - 1) : NaN;
  if (type === "time" && (m = /^(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(v))) return +m[1] < 24 && +m[2] < 60 ? ((+m[1] * 60 + +m[2]) * 60 + +(m[3] ?? 0)) * 1000 + +(m[4] ?? 0) : NaN;
  if (type === "datetime-local" && (m = /^(\d{4,})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(v))) { const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0), +(m[7] ?? 0)); return +m[4] < 24 && +m[5] < 60 && !Number.isNaN(t) ? t : NaN; }
  return NaN;
}
const numeric = (type, v) => (v === "" ? NaN : type === "number" || type === "range" ? (/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v) ? Number(v) : NaN) : parseDate(type, v));
export class HTMLInputElement extends HTMLElement {
  _value = ""; _dirtyValue = false; _checked = false; _dirtyChecked = false; _custom = ""; _edited = false; _files = []; _selection = null; _indeterminate = false;
  get type() { const t = (this.getAttribute("type") ?? "text").toLowerCase(); return INPUT_TYPES.has(t) ? t : "text"; } set type(v) { this.setAttribute("type", v); }
  get defaultValue() { return this.getAttribute("value") ?? ""; } set defaultValue(v) { this.setAttribute("value", v); }
  get value() {
    const t = this.type;
    if (t === "checkbox" || t === "radio") return this.getAttribute("value") ?? "on";
    if (t === "submit" || t === "reset" || t === "button" || t === "image") return this._dirtyValue ? this._value : this.getAttribute("value") ?? "";
    if (t === "file") return this._files.length ? "C:\\fakepath\\" + this._files[0].name : "";
    const raw = this._dirtyValue ? this._value : this.getAttribute("value") ?? "";
    return this._sanitize(raw);
  }
  set value(v) {
    const t = this.type;
    if (t === "checkbox" || t === "radio") { this.setAttribute("value", String(v)); return; }
    if (t === "file") { if (v === "") this._files = []; else throw dom("Failed to set the 'value' property on 'HTMLInputElement': This input element accepts a filename, which may only be programmatically set to the empty string.", "InvalidStateError"); return; }
    this._setValue(v === null ? "" : String(v));
  }
  _setValue(v) { this._value = this._sanitize(v); this._dirtyValue = true; this._selection = null; }
  _sanitize(v) {
    const t = this.type;
    if (TEXTY.test(t)) v = v.replace(/[\r\n]/g, "");
    if (t === "email") v = v.replace(/[\r\n]/g, "").trim();
    if (t === "url") v = v.replace(/[\r\n]/g, "").trim();
    if (t === "number") return Number.isNaN(numeric("number", v)) ? "" : v;
    if (t === "range") { const lo = this._min(), hi = this._max(); let n = numeric("range", v); if (Number.isNaN(n)) n = hi < lo ? lo : lo + (hi - lo) / 2; n = Math.min(Math.max(n, lo), Math.max(lo, hi)); const step = this._step(); if (step) n = lo + Math.round((n - lo) / step) * step; return String(Math.min(n, hi)); }
    if (/^(date|month|week|time|datetime-local)$/.test(t)) return Number.isNaN(parseDate(t, v)) && v !== "" ? "" : v.replace(" ", "T").replace(/^(.*T\d\d:\d\d)(:00)?$/, "$1");
    if (t === "color") return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : "#000000";
    return v;
  }
  get checked() { return this._dirtyChecked ? this._checked : this.hasAttribute("checked"); }
  set checked(v) { this._setChecked(!!v); }
  _setChecked(on) {
    this._checked = on; this._dirtyChecked = true; this._indeterminate = false;
    if (on && this.type === "radio") for (const r of radioGroup(this)) if (r !== this) { r._checked = false; r._dirtyChecked = true; }
  }
  get defaultChecked() { return this.hasAttribute("checked"); } set defaultChecked(v) { this.toggleAttribute("checked", !!v); }
  get indeterminate() { return this._indeterminate; } set indeterminate(v) { this._indeterminate = !!v; }
  get files() { return Object.assign([...this._files], { item: i => this._files[i] ?? null }); }
  set files(list) { this._files = [...list]; }
  /** Test helper: what choosing files in the file picker does. */
  _chooseFiles(list) { this._files = [...list]; this.dispatchEvent(new Event("input", { bubbles: true, composed: true })); this.dispatchEvent(new Event("change", { bubbles: true })); }
  get valueAsNumber() { const t = this.type; return WITH_RANGE.test(t) ? numeric(t, this.value) : NaN; }
  set valueAsNumber(n) { if (this.type === "number" || this.type === "range") this.value = Number.isNaN(n) ? "" : String(n); else throw dom("This input element does not support Number values.", "InvalidStateError"); }
  get valueAsDate() { const t = this.type; const n = t === "date" || t === "time" ? numeric(t, this.value) : NaN; return Number.isNaN(n) ? null : new Date(n); }
  get list() { const id = this.getAttribute("list"); const l = id ? this.getRootNode().getElementById?.(id) ?? null : null; return l?.localName === "datalist" ? l : null; }
  _min() { const n = numeric(this.type, this.getAttribute("min") ?? ""); return Number.isNaN(n) ? (this.type === "range" ? 0 : NaN) : n; }
  _max() { const n = numeric(this.type, this.getAttribute("max") ?? ""); return Number.isNaN(n) ? (this.type === "range" ? 100 : NaN) : n; }
  _step() { const a = this.getAttribute("step"); if (a?.toLowerCase() === "any") return 0; const n = Number(a); const scale = this.type === "date" ? 86400000 : this.type === "month" ? 1 : this.type === "time" || this.type === "datetime-local" ? 1000 : 1; return Number.isFinite(n) && n > 0 ? n * scale : (this.type === "range" || this.type === "number" ? 1 : scale); }
  stepUp(n = 1) { this._stepBy(n); } stepDown(n = 1) { this._stepBy(-n); }
  _stepBy(n) {
    const t = this.type; if (!/^(number|range)$/.test(t)) throw dom("This form control does not support stepping.", "InvalidStateError");
    const step = this._step() || 1, cur = Number.isNaN(this.valueAsNumber) ? 0 : this.valueAsNumber; let next = cur + n * step;
    const lo = this._min(), hi = this._max(); if (!Number.isNaN(hi) && next > hi) next = hi; if (!Number.isNaN(lo) && next < lo) next = lo;
    this._setValue(String(next));
  }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  get form() { return formOwner(this); }
  get labels() { return this.type === "hidden" ? null : labelsOf(this); }
  get validity() { return new ValidityState(() => this._flags()); }
  get validationMessage() { const f = this._flags(); return FLAGS.some(k => f[k]) ? this._custom || messageFor(f) : ""; }
  get willValidate() { return !matches(this, ":disabled", null) && !this.hasAttribute("readonly") && !/^(hidden|reset|button)$/.test(this.type); }
  setCustomValidity(m) { this._custom = String(m); }
  checkValidity() { return check(this, this.willValidate, this._flags()); }
  reportValidity() { const ok = this.checkValidity(); if (!ok) this.focus(); return ok; }
  _flags() {
    const f = {}, t = this.type, v = this.value;
    if (this._custom) f.customError = true;
    if (!this.willValidate) return f;
    if (this.hasAttribute("required")) {
      if (t === "checkbox") f.valueMissing = !this.checked;
      else if (t === "radio") f.valueMissing = !radioGroup(this).some(r => r.checked);
      else if (t === "file") f.valueMissing = !this._files.length;
      else if (!/^(range|color|hidden)$/.test(t)) f.valueMissing = v === "";
    }
    if (v !== "") {
      if (t === "email") { const parts = this.hasAttribute("multiple") ? v.split(",").map(s => s.trim()) : [v]; f.typeMismatch = parts.some(p => !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(p)); }
      if (t === "url") { try { new URL(v); } catch { f.typeMismatch = true; } }
      const pattern = this.getAttribute("pattern");
      if (pattern !== null && TEXTY.test(t)) { try { f.patternMismatch = !new RegExp(`^(?:${pattern})$`, "v").test(v); } catch { /* an invalid pattern is ignored */ } }
      if (this._edited && TEXTY.test(t)) {
        const max = parseInt(this.getAttribute("maxlength"), 10), min = parseInt(this.getAttribute("minlength"), 10);
        if (Number.isFinite(max) && v.length > max) f.tooLong = true;
        if (Number.isFinite(min) && v.length < min) f.tooShort = true;
      }
      if (WITH_RANGE.test(t)) {
        const n = numeric(t, v), lo = this._min(), hi = this._max();
        if (!Number.isNaN(n)) {
          if (!Number.isNaN(lo) && n < lo) f.rangeUnderflow = true;
          if (!Number.isNaN(hi) && n > hi) f.rangeOverflow = true;
          const step = this._step();
          if (step && (t === "number" || t === "range" || t === "date" || t === "time" || t === "datetime-local" || t === "month")) { const base = Number.isNaN(lo) ? 0 : lo; const k = (n - base) / step; if (Math.abs(k - Math.round(k)) > 1e-7) f.stepMismatch = true; }
        }
      }
    }
    return f;
  }
  _resetControl() { this._value = ""; this._dirtyValue = false; this._checked = false; this._dirtyChecked = false; this._files = []; this._custom = ""; this._edited = false; this._selection = null; this._indeterminate = false; }
  _activation(event) {
    const t = this.type;
    if (matches(this, ":disabled", null)) return null;
    if (t === "checkbox") { let was; return { pre: () => { was = [this.checked, this._indeterminate, this._dirtyChecked]; this._setChecked(!this.checked); }, cancel: () => { this._checked = was[0]; this._indeterminate = was[1]; this._dirtyChecked = was[2]; }, run: () => { if (!this._connected) return; this.dispatchEvent(new Event("input", { bubbles: true, composed: true })); this.dispatchEvent(new Event("change", { bubbles: true })); } }; }
    if (t === "radio") { let was, group; return { pre: () => { group = radioGroup(this).map(r => [r, r.checked, r._dirtyChecked]); was = this.checked; this._setChecked(true); }, cancel: () => { for (const [r, c, d] of group) { r._checked = c; r._dirtyChecked = d; } }, run: () => { if (!this._connected || was) return; this.dispatchEvent(new Event("input", { bubbles: true, composed: true })); this.dispatchEvent(new Event("change", { bubbles: true })); } }; }
    if (t === "submit" || t === "image") return { run: () => formOwner(this)?._trySubmit(this) };
    if (t === "reset") return { run: () => formOwner(this)?.reset() };
    if (t === "file") return { run: () => this.dispatchEvent(new Event("filepicker", { bubbles: true })) };
    return null;
  }
  _cloneState(copy) { copy._value = this._value; copy._dirtyValue = this._dirtyValue; copy._checked = this._checked; copy._dirtyChecked = this._dirtyChecked; }
}
textApi(HTMLInputElement);
attrs(HTMLInputElement, ["name"], ["placeholder"], ["accept"], ["autocomplete"], ["pattern"], ["min"], ["max"], ["step"], ["alt"], ["src"], ["inputMode", "inputmode"], ["enterKeyHint", "enterkeyhint"], ["readOnly", "readonly", "bool"], ["required", "required", "bool"], ["multiple", "multiple", "bool"], ["minLength", "minlength", "long"], ["maxLength", "maxlength", "long"], ["size", "size", "long"]);
function radioGroup(r) {
  const name = r.getAttribute("name");
  if (!name) return [r];
  const root = r.getRootNode(), owner = formOwner(r);
  return queryAll(root, "input", null, false).filter(x => x.type === "radio" && x.getAttribute("name") === name && formOwner(x) === owner);
}
const messageFor = f => f.valueMissing ? "Please fill out this field." : f.typeMismatch ? "Please enter a valid value." : f.patternMismatch ? "Please match the requested format." : f.tooLong ? "Please shorten this text." : f.tooShort ? "Please lengthen this text." : f.rangeUnderflow ? "Value must be greater than or equal to the minimum." : f.rangeOverflow ? "Value must be less than or equal to the maximum." : f.stepMismatch ? "Please enter a valid value." : f.badInput ? "Please enter a number." : "Invalid value.";

/* ---------- textarea ---------- */
export class HTMLTextAreaElement extends HTMLElement {
  _value = ""; _dirtyValue = false; _custom = ""; _edited = false; _selection = null;
  get type() { return "textarea"; }
  get defaultValue() { return this.textContent; } set defaultValue(v) { this.textContent = v; }
  get value() { return (this._dirtyValue ? this._value : this.textContent).replace(/\r\n?/g, "\n"); }
  set value(v) { this._setValue(v === null ? "" : String(v)); }
  _setValue(v) { this._value = v.replace(/\r\n?/g, "\n"); this._dirtyValue = true; this._selection = null; }
  get textLength() { return this.value.length; }
  get rows() { const n = parseInt(this.getAttribute("rows"), 10); return n > 0 ? n : 2; } set rows(v) { this.setAttribute("rows", String(v)); }
  get cols() { const n = parseInt(this.getAttribute("cols"), 10); return n > 0 ? n : 20; } set cols(v) { this.setAttribute("cols", String(v)); }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  get form() { return formOwner(this); } get labels() { return labelsOf(this); }
  get validity() { return new ValidityState(() => this._flags()); }
  get validationMessage() { const f = this._flags(); return FLAGS.some(k => f[k]) ? this._custom || messageFor(f) : ""; }
  get willValidate() { return !matches(this, ":disabled", null) && !this.hasAttribute("readonly"); }
  setCustomValidity(m) { this._custom = String(m); }
  checkValidity() { return check(this, this.willValidate, this._flags()); }
  reportValidity() { const ok = this.checkValidity(); if (!ok) this.focus(); return ok; }
  _flags() {
    const f = {}, v = this.value;
    if (this._custom) f.customError = true;
    if (!this.willValidate) return f;
    if (this.hasAttribute("required") && v === "") f.valueMissing = true;
    if (this._edited && v !== "") { const max = parseInt(this.getAttribute("maxlength"), 10), min = parseInt(this.getAttribute("minlength"), 10); if (Number.isFinite(max) && v.length > max) f.tooLong = true; if (Number.isFinite(min) && v.length < min) f.tooShort = true; }
    return f;
  }
  _resetControl() { this._value = ""; this._dirtyValue = false; this._custom = ""; this._edited = false; this._selection = null; }
  _cloneState(copy) { copy._value = this._value; copy._dirtyValue = this._dirtyValue; }
}
textApi(HTMLTextAreaElement);
attrs(HTMLTextAreaElement, ["name"], ["placeholder"], ["autocomplete"], ["wrap"], ["readOnly", "readonly", "bool"], ["required", "required", "bool"], ["minLength", "minlength", "long"], ["maxLength", "maxlength", "long"]);

/* ---------- select and option ---------- */
export class HTMLOptionElement extends HTMLElement {
  _selected = false; _dirty = false;
  get value() { return this.getAttribute("value") ?? this.text; } set value(v) { this.setAttribute("value", v); }
  get text() { return this.textContent.replace(/\s+/g, " ").trim(); } set text(v) { this.textContent = v; }
  get label() { return this.getAttribute("label") ?? this.text; } set label(v) { this.setAttribute("label", v); }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  get defaultSelected() { return this.hasAttribute("selected"); } set defaultSelected(v) { this.toggleAttribute("selected", !!v); }
  get selected() { return this._selected; }
  set selected(v) { this._selected = !!v; this._dirty = true; const s = selectOf(this); if (s && v && !s.multiple) for (const o of s._options()) if (o !== this) o._selected = false; }
  get index() { return selectOf(this)?._options().indexOf(this) ?? 0; }
  get form() { return selectOf(this)?.form ?? null; }
  _attrReaction(name) { if (name === "selected" && !this._dirty) { this._selected = this.hasAttribute("selected"); selectOf(this)?._fix(); } }
}
HTMLOptionElement.create = true;
function selectOf(option) { for (let p = option.parentElement; p; p = p.parentElement) { if (p.localName === "select") return p; if (p.localName !== "optgroup") return null; } return null; }
export class HTMLSelectElement extends HTMLElement {
  get type() { return this.multiple ? "select-multiple" : "select-one"; }
  get multiple() { return this.hasAttribute("multiple"); } set multiple(v) { this.toggleAttribute("multiple", !!v); }
  get size() { const n = parseInt(this.getAttribute("size"), 10); return n > 0 ? n : this.multiple ? 4 : 0; } set size(v) { this.setAttribute("size", String(v)); }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  _options() { return queryAll(this, "option", null, false).filter(o => selectOf(o) === this); }
  get options() { const list = this._options(); return Object.assign(NodeList.from(list), { item: i => list[i] ?? null, namedItem: n => list.find(o => o.id === n || o.getAttribute("name") === n) ?? null, add: (o, b) => this.add(o, b), remove: i => list[i]?.remove() }); }
  get length() { return this._options().length; }
  get selectedOptions() { return NodeList.from(this._options().filter(o => o._selected)); }
  get selectedIndex() { return this._options().findIndex(o => o._selected); }
  set selectedIndex(i) { const list = this._options(); for (const o of list) { o._selected = false; o._dirty = true; } if (list[i]) list[i]._selected = true; }
  get value() { return this._options().find(o => o._selected)?.value ?? ""; }
  set value(v) { let hit = false; for (const o of this._options()) { const match = !hit && o.value === String(v); if (match) hit = true; o._dirty = true; o._selected = match; } }
  /** The selectedness setting algorithm: a single select always shows one option when it can. */
  _fix() {
    const list = this._options();
    if (this.multiple) return;
    const chosen = list.filter(o => o._selected);
    if (chosen.length > 1) chosen.slice(0, -1).forEach(o => { o._selected = false; });
    else if (!chosen.length && this.size <= 1) { const first = list.find(o => !o.disabled); if (first) first._selected = true; }
  }
  item(i) { return this._options()[i] ?? null; }
  namedItem(n) { return this._options().find(o => o.id === n || o.getAttribute("name") === n) ?? null; }
  add(option, before = null) { const ref = typeof before === "number" ? this._options()[before] ?? null : before; (ref?.parentNode ?? this).insertBefore(option, ref); }
  remove(i) { if (i === undefined) super.remove(); else this._options()[i]?.remove(); }
  get form() { return formOwner(this); } get labels() { return labelsOf(this); }
  get validity() { return new ValidityState(() => this._flags()); }
  get validationMessage() { return this._flags().valueMissing ? "Please select an item in the list." : ""; }
  get willValidate() { return !matches(this, ":disabled", null); }
  setCustomValidity() {}
  checkValidity() { return check(this, this.willValidate, this._flags()); }
  reportValidity() { const ok = this.checkValidity(); if (!ok) this.focus(); return ok; }
  _flags() { if (!this.willValidate || !this.hasAttribute("required")) return {}; const list = this._options(); const placeholder = !this.multiple && this.size <= 1 && list[0]?.value === "" ? list[0] : null; return { valueMissing: !list.some(o => o._selected && o !== placeholder) }; }
  _resetControl() { for (const o of this._options()) { o._selected = o.hasAttribute("selected"); o._dirty = false; } this._fix(); }
  _attrReaction(name) { if (name === "multiple" || name === "size") this._fix(); }
}
attrs(HTMLSelectElement, ["name"], ["autocomplete"], ["required", "required", "bool"]);
attr(HTMLSelectElement, "multiple", "multiple", "bool");
// options start out selected when they have the attribute; the algorithm above does the rest when the tree changes
const initOption = o => { if (!o._dirty) o._selected = o.hasAttribute("selected"); };
const prevAfterInsert = hooks.afterInsert;
hooks.afterInsert = (parent, nodes) => {
  prevAfterInsert?.(parent, nodes);
  for (const n of nodes) { if (n.nodeType !== 1) continue; (n.localName === "option" ? [n] : queryAll(n, "option", null, false)).forEach(initOption); (n.localName === "select" ? n : n.closest("select"))?._fix?.(); }
  if (parent.localName === "select") parent._fix();
};
hooks.afterRemoved = (parent, child) => {
  if (child.nodeType !== 1) return;
  if (child.localName === "option" || child.localName === "optgroup") (parent.localName === "select" ? parent : parent.closest?.("select"))?._fix?.();
};
export class Option { constructor(text = "", value, defaultSelected = false, selected = false) { const o = state.document.createElement("option"); if (text !== "") o.textContent = text; if (value !== undefined) o.value = value; if (defaultSelected) o.setAttribute("selected", ""); o._selected = !!selected || !!defaultSelected; o._dirty = !!selected; return o; } }

/* ---------- button, label, fieldset, datalist, output ---------- */
export class HTMLButtonElement extends HTMLElement {
  get type() { const t = (this.getAttribute("type") ?? "submit").toLowerCase(); return ["submit", "reset", "button"].includes(t) ? t : "submit"; } set type(v) { this.setAttribute("type", v); }
  get value() { return this.getAttribute("value") ?? ""; } set value(v) { this.setAttribute("value", v); }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  get form() { return formOwner(this); } get labels() { return labelsOf(this); }
  get willValidate() { return this.type === "submit" && !matches(this, ":disabled", null); }
  get validity() { return new ValidityState(() => ({})); } get validationMessage() { return ""; }
  setCustomValidity() {} checkValidity() { return true; } reportValidity() { return true; }
  _activation() {
    if (matches(this, ":disabled", null)) return null;
    if (this.type === "submit") return { run: () => formOwner(this)?._trySubmit(this) };
    if (this.type === "reset") return { run: () => formOwner(this)?.reset() };
    return null;
  }
}
attrs(HTMLButtonElement, ["name"]);
export class HTMLLabelElement extends HTMLElement {
  get htmlFor() { return this.getAttribute("for") ?? ""; } set htmlFor(v) { this.setAttribute("for", v); }
  get control() { return labelControl(this); }
  get form() { return this.control?.form ?? null; }
  _activation(event) {
    const control = this.control;
    if (!control || event.target === control) return null;
    // a click on something interactive inside the label belongs to that element
    for (let n = event.target; n && n !== this; n = n.parentNode) if (n.nodeType === 1 && /^(a|button|input|select|textarea|dl-button)$/.test(n.localName)) return null;
    return { run: () => { control.focus?.(); control.click(); } };
  }
}
export class HTMLFieldSetElement extends HTMLElement {
  get type() { return "fieldset"; }
  get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); }
  get elements() { return Object.assign(NodeList.from(queryAll(this, "*", null, false).filter(isFormAssociated)), {}); }
  get form() { return formOwner(this); }
  get willValidate() { return false; } get validity() { return new ValidityState(() => ({})); }
  checkValidity() { return true; } reportValidity() { return true; } setCustomValidity() {}
}
attrs(HTMLFieldSetElement, ["name"]);
export class HTMLDataListElement extends HTMLElement { get options() { return NodeList.from(queryAll(this, "option", null, false)); } }
export class HTMLOutputElement extends HTMLElement {
  get type() { return "output"; } get value() { return this.textContent; } set value(v) { this.textContent = v; }
  get form() { return formOwner(this); } get labels() { return labelsOf(this); } get willValidate() { return false; }
  get validity() { return new ValidityState(() => ({})); } checkValidity() { return true; } reportValidity() { return true; } setCustomValidity() {}
}

Object.entries({ input: HTMLInputElement, textarea: HTMLTextAreaElement, select: HTMLSelectElement, option: HTMLOptionElement, button: HTMLButtonElement, form: HTMLFormElement, label: HTMLLabelElement, fieldset: HTMLFieldSetElement, datalist: HTMLDataListElement, output: HTMLOutputElement }).forEach(([k, v]) => tagClasses.set(k, v));
tagClasses.set("optgroup", class HTMLOptGroupElement extends HTMLElement { get disabled() { return this.hasAttribute("disabled"); } set disabled(v) { this.toggleAttribute("disabled", !!v); } get label() { return this.getAttribute("label") ?? ""; } set label(v) { this.setAttribute("label", v); } });
export const classes = { Option, HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement, HTMLOptionElement, HTMLButtonElement, HTMLFormElement, HTMLLabelElement, HTMLFieldSetElement, HTMLDataListElement, HTMLOutputElement, ValidityState, ElementInternals, FormData, CustomStateSet };
