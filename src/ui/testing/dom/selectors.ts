// @ts-nocheck
// CSS selectors for querySelector, matches and closest: type, universal, #id, .class, attribute selectors, the combinators, and the common pseudo-classes.
const syntax = selector => new DOMException(`'${selector}' is not a valid selector.`, "SyntaxError");
const cache = new Map();

export function parseSelectorList(text) {
  let list = cache.get(text);
  if (!list) { list = new Parser(text).list(); cache.set(text, list); }
  return list;
}
/** Does the element match the selector (any of the comma separated parts)? `scope` is what :scope means. */
export function matches(el, text, scope = null) {
  const list = parseSelectorList(text);
  return list.some(complex => matchComplex(el, complex, complex.length - 1, scope));
}
export function queryAll(root, text, scope, first) {
  const list = parseSelectorList(text), found = [];
  const visit = node => {
    for (const child of node._kids) {
      if (child.nodeType !== 1) continue;
      if (list.some(c => matchComplex(child, c, c.length - 1, scope))) { found.push(child); if (first) return true; }
      if (visit(child)) return true;
    }
    return false;
  };
  visit(root);
  return found;
}

class Parser {
  constructor(text) { this.s = String(text); this.i = 0; }
  fail() { throw syntax(this.s); }
  ws() { const start = this.i; while (/\s/.test(this.s[this.i] ?? "")) this.i++; return this.i > start; }
  list() {
    const out = [];
    this.ws();
    do { this.ws(); out.push(this.complex()); this.ws(); } while (this.s[this.i] === "," && ++this.i);
    if (this.i < this.s.length) this.fail();
    return out;
  }
  // [compound, combinator, compound, ...] stored as [{ combinator, compound }]
  complex() {
    const parts = [];
    let combinator = "";
    for (;;) {
      const compound = this.compound();
      parts.push({ combinator, compound });
      const hadSpace = this.ws(), c = this.s[this.i];
      if (c === ">" || c === "+" || c === "~") { combinator = c; this.i++; this.ws(); }
      else if (hadSpace && c !== undefined && c !== "," && c !== ")") combinator = " ";
      else break;
    }
    return parts;
  }
  ident() {
    const m = /^(?:-?[A-Za-z_\u00A0-\uFFFF]|--|\\.)(?:[\w\u00A0-\uFFFF-]|\\.)*/.exec(this.s.slice(this.i));
    if (!m) this.fail();
    this.i += m[0].length;
    return m[0].replace(/\\(.)/g, "$1");
  }
  compound() {
    const c = { tag: null, tests: [], never: false };
    let any = false;
    if (this.s[this.i] === "*") { this.i++; any = true; if (this.s[this.i] === "|") this.fail(); }
    else if (/[A-Za-z_\\-]/.test(this.s[this.i] ?? "") && !(this.s[this.i] === "-" && !/[A-Za-z_-]/.test(this.s[this.i + 1] ?? ""))) { c.tag = this.ident().toLowerCase(); any = true; }
    for (;;) {
      const ch = this.s[this.i];
      if (ch === "#") { this.i++; const id = this.ident(); c.tests.push(el => el.getAttribute("id") === id); }
      else if (ch === ".") { this.i++; const name = this.ident(); c.tests.push(el => el.classList.contains(name)); }
      else if (ch === "[") c.tests.push(this.attribute());
      else if (ch === ":") {
        if (this.s[this.i + 1] === ":") { this.i += 2; this.ident(); if (this.s[this.i] === "(") this.skipParens(); c.never = true; }
        else c.tests.push(this.pseudo());
      } else break;
      any = true;
    }
    if (!any) this.fail();
    return c;
  }
  skipParens() { let depth = 0; do { if (this.s[this.i] === "(") depth++; else if (this.s[this.i] === ")") depth--; this.i++; } while (depth > 0 && this.i < this.s.length); }
  attribute() {
    this.i++; this.ws();
    const name = this.ident().toLowerCase(); this.ws();
    if (this.s[this.i] === "]") { this.i++; return el => el.hasAttribute(name); }
    const op = /^[~|^$*]?=/.exec(this.s.slice(this.i));
    if (!op) this.fail();
    this.i += op[0].length; this.ws();
    let value;
    const q = this.s[this.i];
    if (q === '"' || q === "'") {
      let j = this.i + 1, out = "";
      while (j < this.s.length && this.s[j] !== q) { if (this.s[j] === "\\") j++; out += this.s[j++]; }
      if (this.s[j] !== q) this.fail();
      value = out; this.i = j + 1;
    } else value = this.ident();
    this.ws();
    let ci = false;
    if (/[iIsS]/.test(this.s[this.i] ?? "") && /[\s\]]/.test(this.s[this.i + 1] ?? "")) { ci = /[iI]/.test(this.s[this.i]); this.i++; this.ws(); }
    if (this.s[this.i] !== "]") this.fail();
    this.i++;
    const norm = v => ci ? v.toLowerCase() : v, want = norm(value);
    return el => {
      const got = el.getAttribute(name);
      if (got === null) return false;
      const v = norm(got);
      switch (op[0]) {
        case "=": return v === want;
        case "~=": return want !== "" && !/\s/.test(want) && v.split(/\s+/).includes(want);
        case "|=": return v === want || v.startsWith(want + "-");
        case "^=": return want !== "" && v.startsWith(want);
        case "$=": return want !== "" && v.endsWith(want);
        default: return want !== "" && v.includes(want);
      }
    };
  }
  args() {
    this.i++;
    const start = this.i;
    let depth = 1;
    while (this.i < this.s.length && depth > 0) {
      const c = this.s[this.i];
      if (c === "(") depth++; else if (c === ")") depth--; else if (c === '"' || c === "'") { const q = c; this.i++; while (this.i < this.s.length && this.s[this.i] !== q) { if (this.s[this.i] === "\\") this.i++; this.i++; } }
      this.i++;
    }
    if (depth !== 0) this.fail();
    return this.s.slice(start, this.i - 1);
  }
  pseudo() {
    this.i++;
    const name = this.ident().toLowerCase();
    const arg = this.s[this.i] === "(" ? this.args() : null;
    const lists = () => parseSelectorList(arg ?? "");
    switch (name) {
      case "not": { const l = lists(); return (el, scope) => !l.some(c => matchComplex(el, c, c.length - 1, scope)); }
      case "is": case "where": case "matches": case "-webkit-any": { const l = lists(); return (el, scope) => l.some(c => matchComplex(el, c, c.length - 1, scope)); }
      case "has": {
        const rel = (arg ?? "").trim(), child = rel.startsWith(">"), l = parseSelectorList(child ? rel.slice(1) : rel);
        return el => (child ? el.children : queryAll(el, "*", null, false)).some(d => l.some(c => matchComplex(d, c, c.length - 1, el)));
      }
      case "first-child": return el => !prevElement(el);
      case "last-child": return el => !nextElement(el);
      case "only-child": return el => !prevElement(el) && !nextElement(el);
      case "first-of-type": return el => !siblings(el, false, true).length;
      case "last-of-type": return el => !siblings(el, true, true).length;
      case "only-of-type": return el => !siblings(el, false, true).length && !siblings(el, true, true).length;
      case "nth-child": case "nth-last-child": case "nth-of-type": case "nth-last-of-type": {
        const nth = parseNth(arg ?? "", this.s), last = name.includes("last"), type = name.includes("of-type");
        return el => nth(siblings(el, last, type).length + 1);
      }
      case "empty": return el => el._kids.every(k => k.nodeType === 8);
      case "root": return el => el === el.ownerDocument?.documentElement;
      case "scope": return (el, scope) => (scope ? el === scope : el === el.ownerDocument?.documentElement);
      case "checked": return el => (el.localName === "input" && /^(checkbox|radio)$/.test(el.type) && el.checked) || (el.localName === "option" && el.selected);
      case "disabled": return el => isDisabled(el);
      case "enabled": return el => /^(input|button|select|textarea|optgroup|option|fieldset)$/.test(el.localName) && !isDisabled(el);
      case "required": return el => /^(input|select|textarea)$/.test(el.localName) && el.hasAttribute("required");
      case "optional": return el => /^(input|select|textarea)$/.test(el.localName) && !el.hasAttribute("required");
      case "read-only": return el => !readWrite(el);
      case "read-write": return el => readWrite(el);
      case "focus": return el => el.ownerDocument?._focused === el;
      case "focus-visible": return el => el.ownerDocument?._focused === el;
      case "focus-within": return el => { const f = el.ownerDocument?._focused; return !!f && el.contains(f); };
      case "hover": case "active": case "visited": case "target": case "fullscreen": case "paused": case "playing": return () => false;
      case "link": case "any-link": return el => /^(a|area)$/.test(el.localName) && el.hasAttribute("href");
      case "defined": return el => !el.localName.includes("-") || el._ce === "custom";
      case "invalid": return el => { const c = el.validity ? el : el._internals; return !!c?.willValidate && !!c.validity && !c.validity.valid; };
      case "valid": return el => { const c = el.validity ? el : el._internals; return !!c?.willValidate && !!c.validity?.valid; };
      case "placeholder-shown": return el => /^(input|textarea)$/.test(el.localName) && el.hasAttribute("placeholder") && el.value === "";
      case "indeterminate": return el => el.localName === "input" && el.indeterminate === true;
      case "open": return el => /^(details|dialog)$/.test(el.localName) && el.hasAttribute("open");
      case "modal": return el => el.localName === "dialog" && el._modal === true;
      case "popover-open": return el => el._popoverOpen === true;
      case "host": case "host-context": case "state": case "dir": case "lang": return () => false;
      default: this.fail();
    }
  }
}
const isDisabled = el => {
  if (!/^(input|button|select|textarea|optgroup|option|fieldset)$/.test(el.localName) && !el.constructor.formAssociated) return false;
  if (el.hasAttribute("disabled")) return true;
  if (el.localName === "option" && el.parentElement?.localName === "optgroup" && el.parentElement.hasAttribute("disabled")) return true;
  for (let p = el.parentElement, prev = el; p; prev = p, p = p.parentElement) {
    if (p.localName === "fieldset" && p.hasAttribute("disabled")) {
      const legend = p.children.find(c => c.localName === "legend");
      if (!legend || !legend.contains(el)) return true;
    }
  }
  return false;
};
const readWrite = el => {
  if (el.localName === "textarea" || (el.localName === "input" && /^(text|search|tel|url|email|password|number|date|datetime-local|time|month|week)$/.test(el.type))) return !el.hasAttribute("readonly") && !isDisabled(el);
  return el.isContentEditable === true || el.getAttribute?.("contenteditable") === "" || el.getAttribute?.("contenteditable") === "true";
};
function prevElement(el) { for (let n = el.previousSibling; n; n = n.previousSibling) if (n.nodeType === 1) return n; return null; }
function nextElement(el) { for (let n = el.nextSibling; n; n = n.nextSibling) if (n.nodeType === 1) return n; return null; }
function siblings(el, after, sameType) {
  const out = [];
  for (let n = after ? el.nextSibling : el.previousSibling; n; n = after ? n.nextSibling : n.previousSibling)
    if (n.nodeType === 1 && (!sameType || (n.localName === el.localName && n.namespaceURI === el.namespaceURI))) out.push(n);
  return out;
}
function parseNth(text, whole) {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  if (t === "odd") return n => n % 2 === 1;
  if (t === "even") return n => n % 2 === 0;
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(t) ?? /^([+-]?\d+)$/.exec(t);
  if (!m) throw syntax(whole);
  if (m.length === 2 && !t.includes("n")) return n => n === Number(m[1]);
  const a = m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : Number(m[1]), b = Number(m[2] ?? 0);
  return n => (a === 0 ? n === b : (n - b) / a >= 0 && Number.isInteger((n - b) / a));
}

function matchCompound(el, compound, scope) {
  if (compound.never) return false;
  if (compound.tag && el.localName.toLowerCase() !== compound.tag) return false;
  return compound.tests.every(t => t(el, scope));
}
function matchComplex(el, complex, index, scope) {
  const { combinator, compound } = complex[index];
  if (!matchCompound(el, compound, scope)) return false;
  if (index === 0) return true;
  switch (combinator) {
    case ">": return !!el.parentElement && matchComplex(el.parentElement, complex, index - 1, scope);
    case " ": for (let p = el.parentElement; p; p = p.parentElement) if (matchComplex(p, complex, index - 1, scope)) return true; return false;
    case "+": { const p = prevElement(el); return !!p && matchComplex(p, complex, index - 1, scope); }
    case "~": for (let p = prevElement(el); p; p = prevElement(p)) if (matchComplex(p, complex, index - 1, scope)) return true; return false;
    default: return false;
  }
}
