// @ts-nocheck  (an emulator of browser classes: it is checked by running it, see ../dom.test.ts)
// installDom(): makes this process look like a browser page for the library's elements: window, document, customElements, the element classes, events, observers,
// timers (animation frames), matchMedia, getComputedStyle, a clipboard and storage. uninstallDom() puts back what was there before.
import * as events from "./events.ts";
import * as nodes from "./nodes.ts";
import { classes as formClasses } from "./forms.ts";
import { classes as elementClasses } from "./elements.ts";

const { state } = nodes;
let saved = null;

class CSSStyleSheet {
  cssRules = []; _text = "";
  replaceSync(text) { this._text = String(text); this.cssRules = splitRules(this._text); }
  replace(text) { this.replaceSync(text); return Promise.resolve(this); }
  insertRule(rule, index = 0) { this.cssRules.splice(index, 0, { cssText: String(rule) }); this._text = this.cssRules.map(r => r.cssText).join("\n"); return index; }
  deleteRule(index) { this.cssRules.splice(index, 1); this._text = this.cssRules.map(r => r.cssText).join("\n"); }
  get cssText() { return this._text; }
}
function splitRules(text) {
  const out = []; let depth = 0, start = 0;
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < clean.length; i++) { const c = clean[i]; if (c === "{") depth++; else if (c === "}") { depth--; if (depth === 0) { out.push({ cssText: clean.slice(start, i + 1).trim() }); start = i + 1; } } else if (c === ";" && depth === 0) { out.push({ cssText: clean.slice(start, i + 1).trim() }); start = i + 1; } }
  return out;
}

export class ResizeObserver {
  static all = new Set();
  constructor(callback) { this._callback = callback; this._targets = new Set(); ResizeObserver.all.add(this); }
  observe(target) { this._targets.add(target); }
  unobserve(target) { this._targets.delete(target); }
  disconnect() { this._targets.clear(); }
  /** Test helper: tells every observer of `target` that it has this size now (and gives it that box). */
  static notify(target, size) {
    if (size) Object.assign(target._box, size);
    const { width, height } = target._box;
    for (const o of ResizeObserver.all) if (o._targets.has(target)) o._callback([{ target, contentRect: { x: 0, y: 0, width, height, top: 0, left: 0, right: width, bottom: height }, borderBoxSize: [{ inlineSize: width, blockSize: height }], contentBoxSize: [{ inlineSize: width, blockSize: height }] }], o);
  }
}
class IntersectionObserver {
  constructor(callback) { this._callback = callback; this._targets = new Set(); }
  observe(t) { this._targets.add(t); } unobserve(t) { this._targets.delete(t); } disconnect() { this._targets.clear(); } takeRecords() { return []; }
}

class MediaQueryList extends events.EventTarget {
  constructor(media) { super(); this.media = media; this.onchange = null; }
  get matches() { return evaluateMedia(this.media); }
  addListener(fn) { this.addEventListener("change", fn); } removeListener(fn) { this.removeEventListener("change", fn); }
}
const media = { overrides: new Map(), lists: new Set() };
function evaluateMedia(query) {
  if (media.overrides.has(query)) return media.overrides.get(query);
  return query.split(",").some(part => part.trim().split(/\s+and\s+/).every(cond => {
    const m = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(cond.trim());
    if (!m) return /^(all|screen)$/.test(cond.trim());
    const [, feature, value] = m, w = globalThis.innerWidth, h = globalThis.innerHeight;
    switch (feature) {
      case "min-width": return w >= parseFloat(value); case "max-width": return w <= parseFloat(value);
      case "min-height": return h >= parseFloat(value); case "max-height": return h <= parseFloat(value);
      case "pointer": return value === "fine"; case "any-pointer": return value === "fine"; case "hover": return value === "hover";
      case "prefers-reduced-motion": return value === "no-preference"; case "prefers-color-scheme": return value === "dark";
      case "orientation": return value === (w >= h ? "landscape" : "portrait");
      default: return false;
    }
  }));
}

class Storage {
  _map = new Map();
  get length() { return this._map.size; } key(i) { return [...this._map.keys()][i] ?? null; }
  getItem(k) { return this._map.get(String(k)) ?? null; } setItem(k, v) { this._map.set(String(k), String(v)); } removeItem(k) { this._map.delete(String(k)); } clear() { this._map.clear(); }
}
const makeStorage = () => new Proxy(new Storage(), { get: (t, p) => (p in t || typeof p === "symbol" ? t[p] : t.getItem(p) ?? undefined), set: (t, p, v) => { t.setItem(p, v); return true; }, deleteProperty: (t, p) => { t.removeItem(p); return true; }, has: (t, p) => p in t || t._map.has(p), ownKeys: t => [...t._map.keys()], getOwnPropertyDescriptor: (t, p) => (t._map.has(p) ? { enumerable: true, configurable: true, value: t.getItem(p) } : undefined) });

/** CSS.escape as the specification describes it, and a supports() that says yes. */
const CSSNamespace = {
  escape(value) {
    const s = String(value); let out = "";
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i), ch = s[i];
      if (c === 0) out += "\ufffd";
      else if ((c >= 1 && c <= 0x1f) || c === 0x7f || (i === 0 && c >= 48 && c <= 57) || (i === 1 && c >= 48 && c <= 57 && s.charCodeAt(0) === 45)) out += "\\" + c.toString(16) + " ";
      else if (i === 0 && c === 45 && s.length === 1) out += "\\" + ch;
      else if (c >= 0x80 || c === 45 || c === 95 || (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) out += ch;
      else out += "\\" + ch;
    }
    return out;
  },
  supports: () => true,
};
class Range { selectNodeContents() {} collapse() {} setStart() {} setEnd() {} getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; } getClientRects() { return []; } cloneContents() { return state.document.createDocumentFragment(); } detach() {} }
class DOMRect { constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height }); } }

function computedStyle(el) {
  const inline = el.style;
  const defaults = { display: el.nodeType === 1 && /^(div|p|section|article|header|footer|main|nav|ul|ol|li|pre|h[1-6]|form|details|dialog|fieldset)$/.test(el.localName) ? "block" : "inline", visibility: "visible", position: "static", direction: "ltr", opacity: "1", cursor: "auto", overflow: "visible", "pointer-events": "auto" };
  const style = { getPropertyValue: n => { const v = inline.getPropertyValue(n); return v || (n in defaults ? defaults[n] : ""); }, getPropertyPriority: () => "", length: 0 };
  return new Proxy(style, { get: (t, p) => (p in t || typeof p === "symbol" ? t[p] : t.getPropertyValue(String(p).replace(/[A-Z]/g, c => "-" + c.toLowerCase()))) });
}

export function installDom({ url = "http://localhost/", width = 1024, height = 768 } = {}) {
  if (saved) throw new Error("installDom() was already called");
  const g = globalThis;
  const own = { ...events, ...nodes, ...formClasses, ...elementClasses, CSSStyleSheet, ResizeObserver, IntersectionObserver, MediaQueryList, Storage, Range, DOMRect };
  delete own.state; delete own.hooks; delete own.tagClasses; delete own.upgrade; delete own.createElementOf; delete own.createDocument; delete own.slotAssigned; delete own.notify; delete own.serialize; delete own.parseFragment; delete own.dispatch; delete own.setDispatchHooks; delete own.HTML_NS; delete own.SVG_NS; delete own.classes;
  saved = new Map();
  const put = (name, value) => { if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(g, name) ?? null); Object.defineProperty(g, name, { value, writable: true, configurable: true, enumerable: false }); };
  const registry = new nodes.CustomElementRegistry();
  for (const [name, value] of Object.entries(own)) put(name, value);
  put("window", g); put("self", g);
  put("customElements", registry);
  state.window = g; state.document = null;
  const doc = nodes.createDocument();
  state.document = doc;
  doc.URL = doc.documentURI = url;
  put("document", doc);
  put("innerWidth", width); put("innerHeight", height); put("devicePixelRatio", 1); put("scrollX", 0); put("scrollY", 0); put("pageXOffset", 0); put("pageYOffset", 0);
  put("screen", { width, height, availWidth: width, availHeight: height, orientation: { type: "landscape-primary" } });
  put("visualViewport", { width, height, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} });
  const frames = new Map(); let nextFrame = 1;
  put("requestAnimationFrame", cb => { const id = nextFrame++; frames.set(id, setTimeout(() => { frames.delete(id); cb(performance.now()); }, 0)); return id; });
  put("cancelAnimationFrame", id => { clearTimeout(frames.get(id)); frames.delete(id); });
  put("matchMedia", query => { const l = new MediaQueryList(String(query)); media.lists.add(l); return l; });
  put("getComputedStyle", el => computedStyle(el));
  put("getSelection", () => ({ rangeCount: 0, anchorNode: null, focusNode: null, isCollapsed: true, toString: () => "", removeAllRanges() {}, addRange() {}, getRangeAt: () => new Range(), collapse() {}, selectAllChildren() {} }));
  put("scrollTo", () => {}); put("scrollBy", () => {}); put("focus", () => {}); put("blur", () => {}); put("open", () => null); put("print", () => {});
  put("alert", () => {}); put("confirm", () => true); put("prompt", () => null);
  put("location", new URL(url)); put("history", { length: 1, state: null, pushState() {}, replaceState() {}, back() {}, forward() {}, go() {} });
  put("localStorage", makeStorage()); put("sessionStorage", makeStorage());
  const clipboard = { _text: "", writeText: async text => { clipboard._text = String(text); }, readText: async () => clipboard._text, _fail: false };
  clipboard.writeText = async text => { if (clipboard._fail) throw new DOMException("Write permission denied.", "NotAllowedError"); clipboard._text = String(text); };
  put("navigator", { userAgent: "Mozilla/5.0 (DocLab DOM emulator)", language: "en-US", languages: ["en-US"], platform: "Linux", onLine: true, maxTouchPoints: 0, hardwareConcurrency: 4, clipboard, serviceWorker: undefined, storage: undefined });
  put("CSS", CSSNamespace);
  put("DOMParser", class DOMParser { parseFromString(text) { const d = nodes.createDocument(); d.body.innerHTML = text; return d; } });
  // the window is the process, so it gets the EventTarget methods; events on the document go on up to it
  const target = new events.EventTarget();
  put("addEventListener", (...a) => target.addEventListener(...a));
  put("removeEventListener", (...a) => target.removeEventListener(...a));
  put("dispatchEvent", e => target.dispatchEvent(e));
  doc._eventParent = () => target;
  return { window: g, document: doc, clipboard, media, ResizeObserver };
}

export function uninstallDom() {
  if (!saved) return;
  for (const [name, desc] of saved) { if (desc) Object.defineProperty(globalThis, name, desc); else delete globalThis[name]; }
  saved = null; state.window = null; state.document = null;
}
export function setMedia(query, on) {
  media.overrides.set(query, on);
  for (const l of media.lists) if (l.media === query) l.dispatchEvent(new events.Event("change"));
}
export function clearMedia() { media.overrides.clear(); }
