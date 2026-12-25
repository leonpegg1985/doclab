// @ts-nocheck
// The node tree: Node, CharacterData (Text, Comment), DocumentFragment, ShadowRoot, Element, HTMLElement, Document, the live helper objects
// (DOMTokenList, style, dataset), MutationObserver, and the custom element registry with its upgrade rules.
import { EventTarget, Event, FocusEvent, setDispatchHooks } from "./events.ts";
import { parseFragment, serialize, serializeChildren } from "./html.ts";
import { matches, queryAll } from "./selectors.ts";

export const HTML_NS = "http://www.w3.org/1999/xhtml", SVG_NS = "http://www.w3.org/2000/svg";
export const state = { document: null, window: null };   // set by installDom
export const tagClasses = new Map();                       // "input" -> HTMLInputElement, filled in by elements.ts
export const hooks = { keyDefault: null, makeInternals: null, formReset: null, attrHook: null, afterInsert: null, afterRemove: null, connectHook: null };
const dom = (message, name) => new DOMException(message, name);

export class NodeList extends Array {
  static get [Symbol.species]() { return Array; }
  item(i) { return this[i] ?? null; }
}

/* ---------- MutationObserver ---------- */
const observers = new Set();
let delivering = false;
function queueDelivery() {
  if (delivering) return;
  delivering = true;
  queueMicrotask(() => {
    delivering = false;
    for (const o of [...observers]) { const records = o._records.splice(0); if (records.length) o._callback.call(o, records, o); }
  });
}
function notify(target, record) {
  const seen = new Set();
  for (let n = target; n; n = n._parent) {
    for (const { observer, options } of n._observed ?? []) {
      if (seen.has(observer) || (n !== target && !options.subtree)) continue;
      const want = record.type === "childList" ? options.childList : record.type === "characterData" ? options.characterData : options.attributes;
      if (!want) continue;
      if (record.type === "attributes" && options.attributeFilter && !options.attributeFilter.includes(record.attributeName)) continue;
      seen.add(observer);
      observer._records.push({ ...record, oldValue: (record.type === "attributes" && options.attributeOldValue) || (record.type === "characterData" && options.characterDataOldValue) ? record.oldValue : null });
    }
  }
  if (seen.size) queueDelivery();
}
export class MutationObserver {
  _callback; _records = []; _nodes = new Set();
  constructor(callback) { if (typeof callback !== "function") throw new TypeError("The callback provided as parameter 1 is not a function."); this._callback = callback; observers.add(this); }
  observe(node, options = {}) {
    const o = { ...options };
    if (o.attributeOldValue || o.attributeFilter) o.attributes ??= true;
    if (o.characterDataOldValue) o.characterData ??= true;
    if (!o.childList && !o.attributes && !o.characterData) throw new TypeError("The options object must set at least one of 'attributes', 'characterData', or 'childList' to true.");
    node._observed = (node._observed ?? []).filter(x => x.observer !== this);
    node._observed.push({ observer: this, options: o });
    this._nodes.add(node);
  }
  disconnect() { for (const n of this._nodes) n._observed = (n._observed ?? []).filter(x => x.observer !== this); this._nodes.clear(); this._records = []; }
  takeRecords() { return this._records.splice(0); }
}

/* ---------- slots ---------- */
const pendingSlots = new Set();
function signalSlot(slot) {
  if (!slot || pendingSlots.has(slot)) return;
  pendingSlots.add(slot);
  queueMicrotask(() => { if (pendingSlots.delete(slot)) slot.dispatchEvent(new Event("slotchange", { bubbles: true })); });
}
function slotsOf(root) { return queryAll(root, "slot", null, false); }
/** The slot in `host`'s shadow tree that a light child with this slot name goes into. */
function slotForName(host, name) {
  const root = host?.shadowRoot ?? host?._shadow;
  if (!root) return null;
  return slotsOf(root).find(s => (s.getAttribute("name") ?? "") === name) ?? null;
}
const slotNameOf = child => (child.nodeType === 1 ? child.getAttribute("slot") ?? "" : "");

/* ---------- Node ---------- */
export class Node extends EventTarget {
  static ELEMENT_NODE = 1; static TEXT_NODE = 3; static COMMENT_NODE = 8; static DOCUMENT_NODE = 9; static DOCUMENT_FRAGMENT_NODE = 11;
  ELEMENT_NODE = 1; TEXT_NODE = 3; COMMENT_NODE = 8; DOCUMENT_NODE = 9; DOCUMENT_FRAGMENT_NODE = 11;
  _parent = null; _kids = []; _connected = false; _observed = null;
  _doc = state.document;
  get ownerDocument() { return this.nodeType === 9 ? null : this._doc; }
  get parentNode() { return this._parent; }
  get parentElement() { return this._parent?.nodeType === 1 ? this._parent : null; }
  get childNodes() { return NodeList.from(this._kids); }
  get firstChild() { return this._kids[0] ?? null; }
  get lastChild() { return this._kids[this._kids.length - 1] ?? null; }
  get previousSibling() { const p = this._parent; if (!p) return null; return p._kids[p._kids.indexOf(this) - 1] ?? null; }
  get nextSibling() { const p = this._parent; if (!p) return null; return p._kids[p._kids.indexOf(this) + 1] ?? null; }
  get isConnected() { return this._connected; }
  get baseURI() { return this._doc?.baseURI ?? ""; }
  get nodeValue() { return null; }
  hasChildNodes() { return this._kids.length > 0; }
  getRootNode(options) {
    let n = this;
    for (;;) {
      if (n._parent) n = n._parent;
      else if (options?.composed && n.host) n = n.host;
      else return n;
    }
  }
  contains(other) { for (let n = other; n; n = n._parent) if (n === this) return true; return false; }
  _eventParent() { return this._assignedSlotNode() ?? this._parent; }
  _flatParent() { return this._assignedSlotNode() ?? this._parent ?? this.getRootNode().host ?? null; }
  _assignedSlotNode() {
    const p = this._parent;
    if (!p || p.nodeType !== 1 || !p._shadow || (this.nodeType !== 1 && this.nodeType !== 3)) return null;
    return slotForName(p, slotNameOf(this));
  }
  get textContent() { return this._kids.map(k => (k.nodeType === 8 ? "" : k.textContent)).join(""); }
  set textContent(value) { this._replaceAll(value === null || value === "" ? [] : [this._doc.createTextNode(String(value))]); }

  /** Raw append used by the parser: no events, no reactions (the nodes are not in a document yet). */
  _appendRaw(child) { child._parent = this; this._kids.push(child); }
  _replaceAll(nodes) {
    for (const k of [...this._kids]) this._removeChild(k);
    for (const n of nodes) this._insert(n, null);
  }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, ref = null) {
    if (!(node instanceof Node)) throw new TypeError("Failed to execute 'insertBefore' on 'Node': parameter 1 is not of type 'Node'.");
    this._checkInsert(node, ref);
    this._insert(node, ref);
    return node;
  }
  _checkInsert(node, ref) {
    if (![1, 9, 11].includes(this.nodeType)) throw dom("This node type does not support this method.", "HierarchyRequestError");
    if (node.contains(this) && node.nodeType !== 11) throw dom("The new child element contains the parent.", "HierarchyRequestError");
    if (ref && ref._parent !== this) throw dom("The node before which the new node is to be inserted is not a child of this node.", "NotFoundError");
    if (node.nodeType === 9) throw dom("Nodes of type '#document' may not be inserted inside nodes of type '" + this.nodeName + "'.", "HierarchyRequestError");
    if (node.nodeType === 3 && this.nodeType === 9) throw dom("Nodes of type '#text' may not be inserted inside nodes of type '#document'.", "HierarchyRequestError");
  }
  _insert(node, ref) {
    const nodes = node.nodeType === 11 ? [...node._kids] : [node];
    if (node.nodeType === 11) { for (const k of nodes) { k._parent = null; } node._kids = []; if (nodes.length) notify(node, { type: "childList", target: node, addedNodes: [], removedNodes: nodes, previousSibling: null, nextSibling: null }); }
    else if (node._parent) { if (ref === node) ref = node.nextSibling; node._parent._removeChild(node); }
    if (!nodes.length) return;
    const prev = ref ? ref.previousSibling : this._kids[this._kids.length - 1] ?? null;
    const at = ref ? this._kids.indexOf(ref) : this._kids.length;
    this._kids.splice(at, 0, ...nodes);
    for (const n of nodes) { n._parent = this; n._doc = this._doc ?? n._doc; }
    notify(this, { type: "childList", target: this, addedNodes: nodes, removedNodes: [], previousSibling: prev, nextSibling: ref });
    hooks.afterInsert?.(this, nodes);
    if (this._connected) for (const n of nodes) n._setConnected(true);
  }
  removeChild(child) {
    if (!(child instanceof Node)) throw new TypeError("Failed to execute 'removeChild' on 'Node': parameter 1 is not of type 'Node'.");
    if (child._parent !== this) throw dom("The node to be removed is not a child of this node.", "NotFoundError");
    this._removeChild(child);
    return child;
  }
  _removeChild(child) {
    const at = this._kids.indexOf(child);
    if (at < 0) return;
    const prev = this._kids[at - 1] ?? null, next = this._kids[at + 1] ?? null;
    hooks.afterRemove?.(this, child);
    this._kids.splice(at, 1);
    child._parent = null;
    notify(this, { type: "childList", target: this, addedNodes: [], removedNodes: [child], previousSibling: prev, nextSibling: next });
    hooks.afterRemoved?.(this, child);
    if (child._connected) child._setConnected(false);
    const doc = this._doc;
    if (doc && doc._focused && child.contains?.(doc._focused)) doc._focused = null;
  }
  replaceChild(node, old) {
    if (old._parent !== this) throw dom("The node to be replaced is not a child of this node.", "NotFoundError");
    const next = old.nextSibling === node ? node.nextSibling : old.nextSibling;
    this._removeChild(old);
    this.insertBefore(node, next);
    return old;
  }
  /** Connected or not changes: custom element callbacks run here, in tree order (the node, then its shadow tree, then its children). */
  _setConnected(on) {
    if (this._connected === on) return;
    this._connected = on;
    hooks.connectHook?.(this, on);
    if (this._shadow) this._shadow._setConnected(on);
    for (const k of [...this._kids]) k._setConnected(on);
  }
  cloneNode(deep = false) { return this._clone(deep); }
  _clone(deep) {
    const copy = this._shallowClone();
    if (deep) for (const k of this._kids) copy._appendRaw(k._clone(true));
    return copy;
  }
  isEqualNode(other) { return !!other && serialize(this) === serialize(other); }
  isSameNode(other) { return this === other; }
  normalize() {}
  compareDocumentPosition(other) {
    if (this === other) return 0;
    if (this.contains(other)) return 20;
    if (other.contains(this)) return 10;
    const all = []; const walk = n => { all.push(n); n._kids.forEach(walk); }; walk(this.getRootNode());
    return all.indexOf(this) < all.indexOf(other) ? 4 : 2;
  }
}

/* ---------- character data ---------- */
export class CharacterData extends Node {
  data = "";
  get nodeValue() { return this.data; }
  set nodeValue(v) { this.textContent = v; }
  get textContent() { return this.data; }
  set textContent(v) { const old = this.data; this.data = String(v ?? ""); notify(this, { type: "characterData", target: this, oldValue: old }); }
  get length() { return this.data.length; }
  appendData(s) { this.textContent = this.data + s; }
  substringData(from, count) { return this.data.substr(from, count); }
  _shallowClone() { return new this.constructor(this.data); }
}
export class Text extends CharacterData {
  nodeType = 3; nodeName = "#text";
  constructor(data = "") { super(); this.data = String(data); }
  get wholeText() { return this.data; }
  splitText(offset) { const rest = this.data.slice(offset); this.textContent = this.data.slice(0, offset); const t = new Text(rest); this._parent?.insertBefore(t, this.nextSibling); return t; }
  get assignedSlot() { return this._assignedSlotNode(); }
}
export class Comment extends CharacterData { nodeType = 8; nodeName = "#comment"; constructor(data = "") { super(); this.data = String(data); } }

/* ---------- parent node helpers shared by Element, DocumentFragment, Document ---------- */
const nodesFrom = (parent, items) => items.map(x => (x instanceof Node ? x : parent._doc.createTextNode(String(x))));
const fragmentOf = (parent, items) => { const f = parent._doc.createDocumentFragment(); for (const n of nodesFrom(parent, items)) f.appendChild(n); return f; };
const parentNodeMixin = {
  get children() { return NodeList.from(this._kids.filter(k => k.nodeType === 1)); },
  get childElementCount() { return this._kids.filter(k => k.nodeType === 1).length; },
  get firstElementChild() { return this._kids.find(k => k.nodeType === 1) ?? null; },
  get lastElementChild() { return [...this._kids].reverse().find(k => k.nodeType === 1) ?? null; },
  append(...items) { this.appendChild(fragmentOf(this, items)); },
  prepend(...items) { this.insertBefore(fragmentOf(this, items), this._kids[0] ?? null); },
  replaceChildren(...items) { const f = fragmentOf(this, items); this._replaceAll([...f._kids]); },
  querySelector(sel) { return queryAll(this, sel, this.nodeType === 1 ? this : null, true)[0] ?? null; },
  querySelectorAll(sel) { return NodeList.from(queryAll(this, sel, this.nodeType === 1 ? this : null, false)); },
  getElementById(id) { return queryAll(this, "*", null, false).find(e => e.getAttribute("id") === id) ?? null; },
};
const childNodeMixin = {
  get previousElementSibling() { for (let n = this.previousSibling; n; n = n.previousSibling) if (n.nodeType === 1) return n; return null; },
  get nextElementSibling() { for (let n = this.nextSibling; n; n = n.nextSibling) if (n.nodeType === 1) return n; return null; },
  remove() { this._parent?._removeChild(this); },
  before(...items) { const p = this._parent; if (!p) return; let ref = this.previousSibling; while (ref && items.includes(ref)) ref = ref.previousSibling; p.insertBefore(fragmentOf(this, items), ref ? ref.nextSibling : p._kids[0] ?? null); },
  after(...items) { const p = this._parent; if (!p) return; let ref = this.nextSibling; while (ref && items.includes(ref)) ref = ref.nextSibling; p.insertBefore(fragmentOf(this, items), ref); },
  replaceWith(...items) { const p = this._parent; if (!p) return; let ref = this.nextSibling; while (ref && items.includes(ref)) ref = ref.nextSibling; p._removeChild(this); p.insertBefore(fragmentOf(this, items), ref); },
};
const mix = (cls, ...sources) => { for (const src of sources) for (const k of Object.getOwnPropertyNames(src)) Object.defineProperty(cls.prototype, k, Object.getOwnPropertyDescriptor(src, k)); };
mix(Text, childNodeMixin); mix(Comment, childNodeMixin);

export class DocumentFragment extends Node {
  nodeType = 11; nodeName = "#document-fragment";
  _shallowClone() { return new DocumentFragment(); }
}
mix(DocumentFragment, parentNodeMixin);
Object.defineProperty(DocumentFragment.prototype, "textContent", Object.getOwnPropertyDescriptor(Node.prototype, "textContent"));

export class ShadowRoot extends DocumentFragment {
  host = null; mode = "open"; delegatesFocus = false; slotAssignment = "named"; clonable = false; _sheets = [];
  _eventParent(event) { return event.composed ? this.host : null; }
  get adoptedStyleSheets() { return this._sheets; }
  set adoptedStyleSheets(list) { this._sheets = [...list]; }
  get styleSheets() { return []; }
  get activeElement() {
    let a = this._doc?._focused ?? null;
    while (a) { const root = a.getRootNode(); if (root === this) return a; a = root.host ?? null; }
    return null;
  }
  get innerHTML() { return serializeChildren(this); }
  set innerHTML(v) { this._replaceAll([...parseFragment(v, this._doc, this.host)._kids]); }
  elementFromPoint() { return null; }
  _shallowClone() { throw dom("ShadowRoot nodes are not clonable.", "NotSupportedError"); }
}

/* ---------- DOMTokenList, style, dataset ---------- */
export class DOMTokenList {
  constructor(el, attr) { this._el = el; this._attr = attr; }
  _tokens() { return (this._el.getAttribute(this._attr) ?? "").split(/\s+/).filter(Boolean); }
  _write(tokens) { this._el.setAttribute(this._attr, [...new Set(tokens)].join(" ")); }
  _check(t) { if (t === "") throw dom("The token provided must not be empty.", "SyntaxError"); if (/\s/.test(t)) throw dom(`The token provided ('${t}') contains HTML space characters, which are not valid in tokens.`, "InvalidCharacterError"); }
  get length() { return this._tokens().length; }
  get value() { return this._el.getAttribute(this._attr) ?? ""; }
  set value(v) { this._el.setAttribute(this._attr, v); }
  item(i) { return this._tokens()[i] ?? null; }
  contains(t) { return this._tokens().includes(String(t)); }
  add(...ts) { ts.forEach(t => this._check(String(t))); const cur = this._tokens(); this._write([...cur, ...ts.map(String)]); }
  remove(...ts) { ts.forEach(t => this._check(String(t))); const cur = this._tokens().filter(t => !ts.map(String).includes(t)); if (this._el.hasAttribute(this._attr) || cur.length) this._write(cur); }
  toggle(t, force) {
    t = String(t); this._check(t);
    const has = this.contains(t);
    if (has && force !== true) { this.remove(t); return false; }
    if (!has && force !== false) { this.add(t); return true; }
    return has;
  }
  replace(a, b) { if (!this.contains(a)) return false; this._write(this._tokens().map(t => (t === a ? String(b) : t))); return true; }
  supports() { return true; }
  forEach(fn, thisArg) { this._tokens().forEach((t, i) => fn.call(thisArg, t, i, this)); }
  entries() { return this._tokens().entries(); } keys() { return this._tokens().keys(); } values() { return this._tokens().values(); }
  [Symbol.iterator]() { return this._tokens()[Symbol.iterator](); }
  toString() { return this.value; }
}

const kebab = s => (s === "cssFloat" ? "float" : s.replace(/[A-Z]/g, c => "-" + c.toLowerCase()).replace(/^(webkit|moz|ms)-/, "-$1-"));
export class CSSStyleDeclaration {
  _map = new Map(); _el = null; _sync = false;
  constructor(el) {
    this._el = el;
    return new Proxy(this, {
      get: (t, p, r) => (typeof p === "symbol" || p in t ? Reflect.get(t, p, t) : t.getPropertyValue(kebab(p))),
      set: (t, p, v) => { if (typeof p === "symbol" || (p in t && p !== "cssFloat")) { t[p] = v; return true; } t.setProperty(kebab(p), v === null ? "" : String(v)); return true; },
      has: (t, p) => p in t || (typeof p === "string" && t._map.has(kebab(p))),
    });
  }
  _parse(text) {
    this._map.clear();
    for (const part of String(text ?? "").split(/;(?![^(]*\))/)) {
      const i = part.indexOf(":");
      if (i < 0) continue;
      const name = part.slice(0, i).trim(), value = part.slice(i + 1).trim();
      if (name) this._map.set(name.startsWith("--") ? name : name.toLowerCase(), value.replace(/\s*!important$/i, "") + (/!important$/i.test(value) ? "!" : ""));
    }
  }
  _write() { if (!this._el) return; this._sync = true; const css = this.cssText; css ? this._el.setAttribute("style", css) : this._el.hasAttribute("style") && this._el.setAttribute("style", ""); this._sync = false; }
  get cssText() { return [...this._map].map(([k, v]) => `${k}: ${v.endsWith("!") ? v.slice(0, -1) + " !important" : v};`).join(" "); }
  set cssText(v) { this._parse(v); this._write(); }
  get length() { return this._map.size; }
  item(i) { return [...this._map.keys()][i] ?? ""; }
  getPropertyValue(name) { const v = this._map.get(name.startsWith("--") ? name : name.toLowerCase()) ?? ""; return v.endsWith("!") ? v.slice(0, -1) : v; }
  getPropertyPriority(name) { return (this._map.get(name) ?? "").endsWith("!") ? "important" : ""; }
  setProperty(name, value, priority = "") {
    name = name.startsWith("--") ? name : name.toLowerCase();
    if (value === "" || value === null) { this._map.delete(name); } else this._map.set(name, String(value).trim() + (priority === "important" ? "!" : ""));
    this._write();
  }
  removeProperty(name) { const old = this.getPropertyValue(name); this._map.delete(name.startsWith("--") ? name : name.toLowerCase()); this._write(); return old; }
  [Symbol.iterator]() { return this._map.keys(); }
}

const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function makeDataset(el) {
  return new Proxy({}, {
    get: (_, p) => (typeof p === "string" ? el.getAttribute("data-" + kebab(p)) ?? undefined : undefined),
    set: (_, p, v) => { el.setAttribute("data-" + kebab(String(p)), String(v)); return true; },
    deleteProperty: (_, p) => { el.removeAttribute("data-" + kebab(String(p))); return true; },
    has: (_, p) => typeof p === "string" && el.hasAttribute("data-" + kebab(p)),
    ownKeys: () => el.getAttributeNames().filter(n => n.startsWith("data-")).map(n => camel(n.slice(5))),
    getOwnPropertyDescriptor: (_, p) => (typeof p === "string" && el.hasAttribute("data-" + kebab(p)) ? { enumerable: true, configurable: true, writable: true, value: el.getAttribute("data-" + kebab(p)) } : undefined),
  });
}

/* ---------- custom elements ---------- */
export class CustomElementRegistry {
  _defs = new Map(); _byCtor = new Map(); _waiting = new Map();
  define(name, ctor, options) {
    if (typeof ctor !== "function") throw new TypeError("The constructor argument is not a constructor.");
    if (!/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name) || ["annotation-xml", "color-profile", "font-face", "font-face-src", "font-face-uri", "font-face-format", "font-face-name", "missing-glyph"].includes(name))
      throw dom(`Failed to execute 'define' on 'CustomElementRegistry': "${name}" is not a valid custom element name`, "SyntaxError");
    if (this._defs.has(name)) throw dom(`Failed to execute 'define' on 'CustomElementRegistry': the name "${name}" has already been used with this registry`, "NotSupportedError");
    if (this._byCtor.has(ctor)) throw dom("Failed to execute 'define' on 'CustomElementRegistry': this constructor has already been used with this registry", "NotSupportedError");
    const def = { name, ctor, observed: new Set(ctor.observedAttributes ?? []), options };
    this._defs.set(name, def); this._byCtor.set(ctor, def);
    const doc = state.document;
    if (doc) for (const el of queryAll(doc, "*", null, false).concat(shadowElements(doc))) if (el.localName === name) upgrade(el);
    this._waiting.get(name)?.forEach(r => r(ctor)); this._waiting.delete(name);
  }
  get(name) { return this._defs.get(name)?.ctor; }
  getName(ctor) { return this._byCtor.get(ctor)?.name ?? null; }
  whenDefined(name) {
    if (!/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name)) return Promise.reject(dom(`"${name}" is not a valid custom element name`, "SyntaxError"));
    if (this._defs.has(name)) return Promise.resolve(this._defs.get(name).ctor);
    return new Promise(r => { if (!this._waiting.has(name)) this._waiting.set(name, []); this._waiting.get(name).push(r); });
  }
  upgrade(root) { for (const el of [root, ...queryAll(root, "*", null, false), ...shadowElements(root)]) if (el.nodeType === 1) upgrade(el); }
}
function shadowElements(root) {
  const out = [];
  const walk = n => { for (const k of n._kids) { if (k.nodeType !== 1) continue; if (k._shadow) { out.push(...queryAll(k._shadow, "*", null, false)); walk(k._shadow); } walk(k); } };
  walk(root);
  return out;
}
let upgradeTarget = null, creating = null;
export function upgrade(el) {
  const def = state.window?.customElements._defs.get(el.localName);
  if (!def || el._ce === "custom" || el._ce === "failed" || el.namespaceURI !== HTML_NS) return;
  Object.setPrototypeOf(el, def.ctor.prototype);
  upgradeTarget = el;
  let result;
  try { result = new def.ctor(); } catch (e) { upgradeTarget = null; el._ce = "failed"; throw e; }
  upgradeTarget = null;
  if (result !== el) { el._ce = "failed"; throw new TypeError("The element constructor did not return the element being upgraded."); }
  el._ce = "custom";
  for (const [name, value] of [...el._attrs]) if (def.observed.has(name)) el.attributeChangedCallback?.(name, null, value);
  if (el._connected) el.connectedCallback?.();
  hooks.upgraded?.(el, def);
}
export function createElementOf(Class, localName, ns) {
  creating = { localName, ns };
  try { return new Class(); } finally { creating = null; }
}

/* ---------- Element ---------- */
export class Element extends Node {
  nodeType = 1; localName = ""; namespaceURI = HTML_NS; prefix = null;
  _attrs = new Map(); _ce = "undefined"; _shadow = null; _style = null; _classList = null; _dataset = null; _box = { x: 0, y: 0, width: 0, height: 0, scrollTop: 0, scrollLeft: 0, scrollWidth: null, scrollHeight: null };
  constructor() {
    super();
    if (creating) { this.localName = creating.localName; this.namespaceURI = creating.ns ?? HTML_NS; creating = null; }
  }
  get nodeName() { return this.tagName; }
  get tagName() { return this.namespaceURI === HTML_NS ? this.localName.toUpperCase() : this.localName; }
  get _svg() { return this.namespaceURI !== HTML_NS; }
  _key(name) { return this._svg ? String(name) : String(name).toLowerCase(); }
  get attributes() {
    const list = [...this._attrs].map(([name, value]) => ({ name, value, localName: name, namespaceURI: null, ownerElement: this }));
    return Object.assign(list, { item: i => list[i] ?? null, getNamedItem: n => list.find(a => a.name === n) ?? null });
  }
  getAttributeNames() { return [...this._attrs.keys()]; }
  hasAttributes() { return this._attrs.size > 0; }
  getAttribute(name) { return this._attrs.get(this._key(name)) ?? null; }
  hasAttribute(name) { return this._attrs.has(this._key(name)); }
  setAttribute(name, value) {
    name = String(name);
    if (!/^[A-Za-z_:][\w:.-]*$/.test(name)) throw dom(`Failed to execute 'setAttribute' on 'Element': '${name}' is not a valid attribute name.`, "InvalidCharacterError");
    this._setAttr(this._key(name), String(value));
  }
  removeAttribute(name) { const key = this._key(name); if (this._attrs.has(key)) this._removeAttr(key); }
  toggleAttribute(name, force) {
    const key = this._key(name), has = this._attrs.has(key);
    if (has && force !== true) { this._removeAttr(key); return false; }
    if (!has && force !== false) { this.setAttribute(name, ""); return true; }
    return has;
  }
  setAttributeNS(_ns, name, value) { this.setAttribute(name.includes(":") ? name : name, value); }
  getAttributeNS(_ns, name) { return this.getAttribute(name); }
  _setAttr(key, value) {
    const old = this._attrs.get(key) ?? null;
    this._attrs.set(key, value);
    notify(this, { type: "attributes", target: this, attributeName: key, attributeNamespace: null, oldValue: old });
    this._attrChanged(key, old, value);
  }
  _removeAttr(key) {
    const old = this._attrs.get(key);
    this._attrs.delete(key);
    notify(this, { type: "attributes", target: this, attributeName: key, attributeNamespace: null, oldValue: old });
    this._attrChanged(key, old, null);
  }
  _attrChanged(name, old, value) {
    if (name === "style" && this._style && !this._style._sync) this._style._parse(value ?? "");
    if (name === "slot") { const p = this._parent; if (p?._shadow) { signalSlot(slotForName(p, old ?? "")); signalSlot(slotForName(p, value ?? "")); } }
    if (name === "name" && this.localName === "slot" && this._connected) { const host = this.getRootNode().host; if (host) host._kids.forEach(k => k.nodeType && signalSlot(slotForName(host, slotNameOf(k)))); }
    hooks.attrHook?.(this, name, old, value);
    if (this._ce === "custom" && old !== value) {
      const def = state.window.customElements._defs.get(this.localName);
      if (def?.observed.has(name)) this.attributeChangedCallback?.(name, old, value);
    }
  }
  get id() { return this.getAttribute("id") ?? ""; } set id(v) { this.setAttribute("id", v); }
  get className() { return this.getAttribute("class") ?? ""; } set className(v) { this.setAttribute("class", v); }
  get slot() { return this.getAttribute("slot") ?? ""; } set slot(v) { this.setAttribute("slot", v); }
  get classList() { return (this._classList ??= new DOMTokenList(this, "class")); }
  get part() { return new DOMTokenList(this, "part"); }
  get dataset() { return (this._dataset ??= makeDataset(this)); }
  get style() { if (!this._style) { this._style = new CSSStyleDeclaration(this); this._style._parse(this.getAttribute("style") ?? ""); } return this._style; }
  set style(v) { this.style.cssText = v; }
  get shadowRoot() { return this._shadow?.mode === "open" ? this._shadow : null; }
  attachShadow(init = {}) {
    if (this._shadow) throw dom("Shadow root cannot be created on a host which already hosts a shadow tree.", "NotSupportedError");
    const okTag = this.namespaceURI === HTML_NS && (this.localName.includes("-") || /^(article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/.test(this.localName));
    if (!okTag) throw dom(`Failed to execute 'attachShadow' on 'Element': This element does not support attachShadow`, "NotSupportedError");
    if (init.mode !== "open" && init.mode !== "closed") throw new TypeError("Failed to execute 'attachShadow' on 'Element': The provided value is not of type 'ShadowRootMode'.");
    const root = new ShadowRoot();
    root.host = this; root.mode = init.mode; root.delegatesFocus = !!init.delegatesFocus; root._doc = this._doc; root._connected = this._connected;
    this._shadow = root;
    return root;
  }
  get assignedSlot() { return this._assignedSlotNode(); }
  get innerHTML() { return serializeChildren(this.localName === "template" ? this.content : this); }
  set innerHTML(v) {
    const target = this.localName === "template" ? this.content : this;
    target._replaceAll([...parseFragment(v, this._doc, this)._kids]);
  }
  get outerHTML() { return serialize(this); }
  set outerHTML(v) { const p = this._parent; if (!p) throw dom("This element has no parent node.", "NoModificationAllowedError"); const f = parseFragment(v, this._doc, p); this.replaceWith(f); }
  insertAdjacentHTML(position, html) {
    const f = parseFragment(html, this._doc, this);
    this._adjacent(position, f);
  }
  insertAdjacentElement(position, el) { this._adjacent(position, el); return el; }
  insertAdjacentText(position, text) { this._adjacent(position, this._doc.createTextNode(text)); }
  _adjacent(position, node) {
    switch (String(position).toLowerCase()) {
      case "beforebegin": this._parent?.insertBefore(node, this); break;
      case "afterbegin": this.insertBefore(node, this._kids[0] ?? null); break;
      case "beforeend": this.appendChild(node); break;
      case "afterend": this._parent?.insertBefore(node, this.nextSibling); break;
      default: throw dom(`The value provided ('${position}') is not one of 'beforebegin', 'afterbegin', 'beforeend', or 'afterend'.`, "SyntaxError");
    }
  }
  matches(sel) { return matches(this, sel, this); }
  webkitMatchesSelector(sel) { return this.matches(sel); }
  closest(sel) { for (let e = this; e; e = e.parentElement) if (matches(e, sel, this)) return e; return null; }
  get children() { return NodeList.from(this._kids.filter(k => k.nodeType === 1)); }
  getElementsByTagName(name) { return NodeList.from(queryAll(this, name === "*" ? "*" : name, null, false)); }
  getElementsByClassName(names) { return NodeList.from(queryAll(this, names.split(/\s+/).filter(Boolean).map(n => "." + n).join(""), null, false)); }
  _shallowClone() {
    const doc = this._doc, copy = doc._createElementNS(this.namespaceURI, this.localName, false);
    for (const [k, v] of this._attrs) copy._attrs.set(k, v);
    if (this.localName === "template") copy.content._kids = [];
    this._cloneState?.(copy);
    return copy;
  }
  _clone(deep) {
    const copy = super._clone(false);
    const from = this.localName === "template" ? this.content : this, to = this.localName === "template" ? copy.content : copy;
    if (deep) for (const k of from._kids) to._appendRaw(k._clone(true));
    return copy;
  }
  /* layout: there is none. Boxes are zero unless a test sets one (see testing helpers). */
  _flatParent() { return this._assignedSlotNode() ?? this._parent ?? this.getRootNode().host ?? null; }
  _isRendered() {
    if (!this._connected) return false;
    for (let n = this; n; n = n._flatParent()) {
      if (n.nodeType !== 1) continue;
      if (n.localName === "template" || n.localName === "head") return false;
      if (n.hasAttribute("hidden") && n.getAttribute("hidden") !== "until-found") return false;
      if (n._style && /^none$/.test(n._style.getPropertyValue("display"))) return false;
      if (n.localName === "dialog" && !n.hasAttribute("open")) return false;
      const p = n._parent;
      if (p?.localName === "details" && !p.hasAttribute("open") && n.localName !== "summary" || (p?.localName === "details" && !p.hasAttribute("open") && n.localName === "summary" && p._kids.find(k => k.localName === "summary") !== n)) return false;
      if (n._popoverOpen === false && n.hasAttribute("popover")) return false;
    }
    return true;
  }
  checkVisibility() { return this._isRendered() && this.localName !== "slot"; }
  getClientRects() { return this._isRendered() && this.localName !== "slot" ? [this.getBoundingClientRect()] : []; }
  getBoundingClientRect() {
    const b = this._box, rendered = this._isRendered();
    const w = rendered ? b.width : 0, h = rendered ? b.height : 0;
    return { x: b.x, y: b.y, left: b.x, top: b.y, width: w, height: h, right: b.x + w, bottom: b.y + h, toJSON() { return { x: b.x, y: b.y, width: w, height: h, left: b.x, top: b.y, right: b.x + w, bottom: b.y + h }; } };
  }
  get clientWidth() { return this._isRendered() ? this._box.width : 0; } get clientHeight() { return this._isRendered() ? this._box.height : 0; }
  get clientTop() { return 0; } get clientLeft() { return 0; }
  get scrollWidth() { return this._box.scrollWidth ?? this.clientWidth; } get scrollHeight() { return this._box.scrollHeight ?? this.clientHeight; }
  get scrollTop() { return this._box.scrollTop; } set scrollTop(v) { this._box.scrollTop = Math.max(0, Math.min(Number(v) || 0, Math.max(0, this.scrollHeight - this.clientHeight))); }
  get scrollLeft() { return this._box.scrollLeft; } set scrollLeft(v) { this._box.scrollLeft = Math.max(0, Number(v) || 0); }
  scrollIntoView() {} scrollTo(a, b) { if (typeof a === "object") { if (a.top !== undefined) this.scrollTop = a.top; if (a.left !== undefined) this.scrollLeft = a.left; } else { this.scrollLeft = a; this.scrollTop = b; } }
  scrollBy(a, b) { const o = typeof a === "object" ? a : { left: a, top: b }; this.scrollTop += o.top ?? 0; this.scrollLeft += o.left ?? 0; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  animate() { return { finished: Promise.resolve(), cancel() {}, finish() {}, addEventListener() {} }; }
  getAnimations() { return []; }
}
mix(Element, parentNodeMixin, childNodeMixin);
Object.defineProperty(Element.prototype, "children", Object.getOwnPropertyDescriptor(Element.prototype, "children"));

/* ---------- HTMLElement: focus, click, dialog-ish helpers shared by all HTML elements ---------- */
const FOCUSABLE_TAGS = /^(button|input|select|textarea)$/;
export class HTMLElement extends Element {
  constructor() {
    super();
    if (upgradeTarget) { const el = upgradeTarget; upgradeTarget = null; return el; }
    if (this.localName) { this._doc = state.document; return; }
    const def = state.window?.customElements._byCtor.get(new.target);
    if (!def) throw new TypeError("Illegal constructor");
    this.localName = def.name; this._ce = "custom"; this._doc = state.document;
  }
  get hidden() { const v = this.getAttribute("hidden"); return v !== null; } set hidden(v) { v === "until-found" ? this.setAttribute("hidden", "until-found") : this.toggleAttribute("hidden", !!v); }
  get title() { return this.getAttribute("title") ?? ""; } set title(v) { this.setAttribute("title", v); }
  get lang() { return this.getAttribute("lang") ?? ""; } set lang(v) { this.setAttribute("lang", v); }
  get dir() { return this.getAttribute("dir") ?? ""; } set dir(v) { this.setAttribute("dir", v); }
  get draggable() { return this.getAttribute("draggable") === "true"; } set draggable(v) { this.setAttribute("draggable", String(!!v)); }
  get inert() { return this.hasAttribute("inert"); } set inert(v) { this.toggleAttribute("inert", !!v); }
  get autofocus() { return this.hasAttribute("autofocus"); } set autofocus(v) { this.toggleAttribute("autofocus", !!v); }
  get isContentEditable() { return /^(|true|plaintext-only)$/.test(this.getAttribute("contenteditable") ?? "false") && this.hasAttribute("contenteditable"); }
  get contentEditable() { return this.getAttribute("contenteditable") ?? "inherit"; } set contentEditable(v) { this.setAttribute("contenteditable", v); }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  get offsetWidth() { return this.clientWidth; } get offsetHeight() { return this.clientHeight; } get offsetTop() { return this._box.y; } get offsetLeft() { return this._box.x; }
  get offsetParent() { return this._isRendered() ? this._doc.body : null; }
  get tabIndex() { const v = this.getAttribute("tabindex"); return v !== null && Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : this._nativelyFocusable() ? 0 : -1; }
  set tabIndex(v) { this.setAttribute("tabindex", String(v)); }
  get popover() { return this.getAttribute("popover"); } set popover(v) { v === null ? this.removeAttribute("popover") : this.setAttribute("popover", v); }
  showPopover() { if (!this.hasAttribute("popover")) throw dom("Not supported on elements that do not have a valid value for the 'popover' attribute.", "NotSupportedError"); if (this._popoverOpen) throw dom("Invalid on popover elements which aren't already showing.", "InvalidStateError"); this._popoverOpen = true; this.dispatchEvent(new (state.window.ToggleEvent)("toggle", { oldState: "closed", newState: "open" })); }
  hidePopover() { if (!this._popoverOpen) return; this._popoverOpen = false; this.dispatchEvent(new (state.window.ToggleEvent)("toggle", { oldState: "open", newState: "closed" })); }
  togglePopover(force) { const open = !!this._popoverOpen; if (force === undefined ? open : !force) { this.hidePopover(); return false; } if (!open) this.showPopover(); return true; }
  attachInternals() {
    const ctor = this.constructor;
    if (this._ce !== "custom" && !state.window.customElements._byCtor.has(ctor)) throw dom("Failed to execute 'attachInternals' on 'HTMLElement': Unable to attach ElementInternals to a customized built-in element.", "NotSupportedError");
    if (this._internals) throw dom("Failed to execute 'attachInternals' on 'HTMLElement': ElementInternals for the specified element was already attached.", "NotSupportedError");
    this._internals = hooks.makeInternals(this);
    return this._internals;
  }
  /** Can the element be focused with focus() (it may still be skipped by the Tab key). */
  _nativelyFocusable() {
    const n = this.localName;
    if (FOCUSABLE_TAGS.test(n)) return !(n === "input" && this.type === "hidden") && !this._isDisabledControl();
    if (n === "a" || n === "area") return this.hasAttribute("href");
    if (n === "summary") return this._parent?.localName === "details" && this._parent._kids.find(k => k.localName === "summary") === this;
    if (n === "iframe" || n === "audio" || n === "video") return true;
    return this.isContentEditable;
  }
  _isDisabledControl() { return matches(this, ":disabled", null); }
  _focusable() {
    if (!this._connected || !this._isRendered() || this.hasAttribute("inert")) return false;
    for (let p = this._flatParent(); p; p = p._flatParent()) if (p.nodeType === 1 && p.hasAttribute?.("inert")) return false;
    if (this._isDisabledControl()) return false;
    return this.hasAttribute("tabindex") ? Number.isFinite(Number(this.getAttribute("tabindex"))) : this._nativelyFocusable();
  }
  focus(options) {
    const doc = this._doc, target = this._focusTarget();
    if (!target || doc._focused === target) return;
    doc._moveFocus(target, options);
  }
  /** Where focus() lands: this element, or (for a shadow host that delegates focus) the first focusable thing inside. */
  _focusTarget() {
    if (this._shadow?.delegatesFocus) {
      const inside = firstFocusable(this._shadow);
      return inside ?? null;
    }
    return this._focusable() ? this : null;
  }
  blur() { const doc = this._doc; if (doc._focused && (doc._focused === this || this.contains(doc._focused) || this._shadow?.contains(doc._focused))) doc._moveFocus(null); }
  click() {
    if (this._isDisabledControl?.() && /^(button|input|select|textarea)$/.test(this.localName)) return;
    this.dispatchEvent(new (state.window.MouseEvent)("click", { bubbles: true, cancelable: true, composed: true, detail: 1 }));
  }
}
function firstFocusable(root) {
  const walk = node => {
    for (const k of node._kids) {
      if (k.nodeType !== 1) continue;
      if (k._focusable?.() && k.tabIndex >= 0) return k;
      if (k._shadow) { if (k._shadow.delegatesFocus) { const inner = firstFocusable(k._shadow); if (inner) return inner; } else { const inner = walk(k._shadow); if (inner) return inner; } }
      if (k.localName === "slot") { for (const a of k.assignedNodes?.({ flatten: true }) ?? []) { if (a.nodeType === 1 && a._focusable?.() && a.tabIndex >= 0) return a; } }
      const found = walk(k);
      if (found) return found;
    }
    return null;
  };
  return walk(root);
}

/* ---------- Document ---------- */
export class Document extends Node {
  nodeType = 9; nodeName = "#document"; _focused = null; _sheets = []; _modals = []; readyState = "complete"; contentType = "text/html"; compatMode = "CSS1Compat";
  URL = "http://localhost/"; documentURI = "http://localhost/"; characterSet = "UTF-8"; cookie = ""; visibilityState = "visible"; hidden = false;
  constructor() { super(); this._doc = this; }
  get ownerDocument() { return null; }
  get baseURI() { return this.URL; }
  get defaultView() { return state.window; }
  get documentElement() { return this._kids.find(k => k.nodeType === 1) ?? null; }
  get head() { return this.documentElement?._kids.find(k => k.localName === "head") ?? null; }
  get body() { return this.documentElement?._kids.find(k => k.localName === "body") ?? null; }
  get scrollingElement() { return this.documentElement; }
  get title() { return this.head?.querySelector("title")?.textContent ?? ""; } set title(v) { let t = this.head?.querySelector("title"); if (!t) { t = this.createElement("title"); this.head?.append(t); } t.textContent = v; }
  get adoptedStyleSheets() { return this._sheets; } set adoptedStyleSheets(list) { this._sheets = [...list]; }
  get styleSheets() { return []; }
  get fonts() { return { ready: Promise.resolve(), load: async () => [], check: () => true }; }
  get activeElement() {
    let a = this._focused;
    if (!a || !a._connected) return this.body;
    for (;;) { const root = a.getRootNode(); if (root === this) return a; if (!root.host) return this.body; a = root.host; }
  }
  hasFocus() { return true; }
  get implementation() { return { createHTMLDocument: () => createDocument() }; }
  createElement(name, options) {
    name = String(name);
    if (!/^[A-Za-z][^\s/>\u0000]*$/.test(name)) throw dom(`Failed to execute 'createElement' on 'Document': The tag name provided ('${name}') is not a valid name.`, "InvalidCharacterError");
    return this._createElementNS(HTML_NS, name.toLowerCase(), true);
  }
  createElementNS(ns, name) { return this._createElementNS(ns || HTML_NS, ns === SVG_NS ? name : name.toLowerCase(), true); }
  /** Makes an element. With `sync`, a defined custom element is constructed on the spot; otherwise it stays un-upgraded until it is connected. */
  _createElementNS(ns, localName, sync) {
    const reg = state.window.customElements;
    if (ns === HTML_NS && sync && reg._defs.has(localName)) return new (reg._defs.get(localName).ctor)();
    const Class = ns === HTML_NS ? tagClasses.get(localName) ?? HTMLElement : tagClasses.get("#svg") ?? Element;
    const el = createElementOf(Class === HTMLElement && !localName.includes("-") ? tagClasses.get("#unknown") ?? HTMLElement : Class, localName, ns);
    el._doc = this;
    return el;
  }
  _createFromParser(localName, attrs, svg) {
    const el = this._createElementNS(svg ? SVG_NS : HTML_NS, localName, false);
    for (const [k, v] of attrs) el._attrs.set(k, v);
    return el;
  }
  createTextNode(data) { const t = new Text(data); t._doc = this; return t; }
  createComment(data) { const c = new Comment(data); c._doc = this; return c; }
  createDocumentFragment() { const f = new DocumentFragment(); f._doc = this; return f; }
  createEvent(type) { const C = { Event: Event, Events: Event, CustomEvent: state.window.CustomEvent, MouseEvent: state.window.MouseEvent, KeyboardEvent: state.window.KeyboardEvent }[type] ?? Event; const e = new C(""); e.initEvent = (t, b, c) => { e.type = t; e.bubbles = !!b; e.cancelable = !!c; }; return e; }
  createRange() { return { selectNodeContents() {}, collapse() {}, setStart() {}, setEnd() {}, getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }), getClientRects: () => [], cloneContents: () => this.createDocumentFragment(), detach() {} }; }
  createTreeWalker(root, whatToShow = 0xffffffff, filter = null) {
    const nodes = []; const walk = n => { for (const k of n._kids) { nodes.push(k); walk(k); } }; walk(root);
    const ok = n => (whatToShow & (1 << (n.nodeType - 1))) !== 0 && (!filter || (typeof filter === "function" ? filter(n) : filter.acceptNode(n)) === 1);
    const list = nodes.filter(ok); let i = -1;
    return { root, get currentNode() { return list[i] ?? root; }, nextNode() { i++; return list[i] ?? null; }, previousNode() { i--; return list[i] ?? null; } };
  }
  importNode(node, deep) { return node.cloneNode(deep); }
  adoptNode(node) { node._parent?._removeChild(node); return node; }
  execCommand() { return false; }
  queryCommandSupported() { return false; }
  elementFromPoint() { return null; } elementsFromPoint() { return []; }
  getSelection() { return state.window.getSelection(); }
  _shallowClone() { return createDocument(); }
  /** Focus moves to `target` (or nowhere), with the blur and focus events a browser sends. */
  _moveFocus(target, options) {
    const prev = this._focused;
    if (prev === target) return;
    this._focused = target;
    const fire = (el, type, bubbles, related) => el?.dispatchEvent(new FocusEvent(type, { bubbles, composed: true, relatedTarget: related }));
    if (prev) { fire(prev, "blur", false, target); fire(prev, "focusout", true, target); }
    if (target) { fire(target, "focus", false, prev); fire(target, "focusin", true, prev); }
  }
  _defaultAction() {}
}
mix(Document, parentNodeMixin);
Object.defineProperty(Document.prototype, "textContent", { get() { return null; }, set() {}, configurable: true });
export function createDocument() {
  const doc = new Document();
  const html = doc._createElementNS(HTML_NS, "html", false), head = doc._createElementNS(HTML_NS, "head", false), body = doc._createElementNS(HTML_NS, "body", false);
  doc._appendRaw(html); html._appendRaw(head); html._appendRaw(body);
  for (const n of [html, head, body]) n._doc = doc;
  for (const n of [doc, html, head, body]) n._connected = true;
  return doc;
}

hooks.connectHook = (node, on) => {
  if (node.nodeType !== 1) return;
  if (on) {
    if (node.localName.includes("-") && node._ce !== "custom" && node._ce !== "failed" && node.namespaceURI === HTML_NS) upgrade(node);
    else if (node._ce === "custom") node.connectedCallback?.();
  } else if (node._ce === "custom") node.disconnectedCallback?.();
  hooks.connected?.(node, on);
};

/* ---------- slots: assignedNodes ---------- */
export function slotAssigned(slot, flatten) {
  const root = slot.getRootNode(), host = root?.host;
  if (!host) return [];
  const name = slot.getAttribute("name") ?? "";
  const first = slotsOf(root).find(s => (s.getAttribute("name") ?? "") === name);
  if (first !== slot) return [];
  let out = host._kids.filter(k => (k.nodeType === 1 || k.nodeType === 3) && slotNameOf(k) === name);
  if (flatten) out = out.flatMap(n => (n.localName === "slot" ? slotAssigned(n, true) : [n]));
  if (flatten && !out.length) out = slot._kids.flatMap(k => (k.localName === "slot" ? slotAssigned(k, true) : [k]));
  return out;
}
hooks.afterInsert = (parent, nodes) => {
  if (parent._shadow) for (const n of nodes) if (n.nodeType === 1 || n.nodeType === 3) signalSlot(slotForName(parent, slotNameOf(n)));
  const root = parent.getRootNode();
  if (root?.host) for (const n of nodes) { if (n.localName === "slot") signalSlot(n); if (n.nodeType === 1) for (const s of queryAll(n, "slot", null, false)) signalSlot(s); }
};
hooks.afterRemove = (parent, child) => {
  if (parent._shadow && (child.nodeType === 1 || child.nodeType === 3)) signalSlot(slotForName(parent, slotNameOf(child)));
};

/* ---------- default actions of events ---------- */
setDispatchHooks({
  activation(path, event) {
    if (!(event instanceof state.window.MouseEvent)) return null;
    const item = path.map(p => p.node).find(n => n._activation);
    return item ? item._activation(event) : null;
  },
  defaultAction(event, path) {
    hooks.keyDefault?.(event, path);
    if (event.type === "keydown" && event.key === "Escape") {
      const doc = state.document, dialog = doc._modals[doc._modals.length - 1];
      if (dialog) { const cancel = new Event("cancel", { cancelable: true }); dialog.dispatchEvent(cancel); if (!cancel.defaultPrevented) dialog.close(); }
    }
  },
});
export { serialize, parseFragment, notify };
