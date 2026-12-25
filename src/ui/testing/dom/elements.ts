// @ts-nocheck  (an emulator of browser classes: it is checked by running it, see ../dom.test.ts)
// The other HTML elements the library touches: template, slot, details, summary, dialog, canvas, a, img, progress, unknown elements and SVG.
import { Event, ToggleEvent } from "./events.ts";
import { DocumentFragment, Element, HTMLElement, NodeList, slotAssigned, state, tagClasses } from "./nodes.ts";
import { queryAll } from "./selectors.ts";

const dom = (message, name) => new DOMException(message, name);
const reflect = (cls, ...list) => { for (const [prop, name = prop.toLowerCase(), kind = "string"] of list) Object.defineProperty(cls.prototype, prop, kind === "bool"
  ? { get() { return this.hasAttribute(name); }, set(v) { this.toggleAttribute(name, !!v); }, configurable: true }
  : { get() { return this.getAttribute(name) ?? ""; }, set(v) { this.setAttribute(name, String(v)); }, configurable: true }); };

export class HTMLUnknownElement extends HTMLElement {}
export class HTMLTemplateElement extends HTMLElement {
  get content() { if (!this._content) { const f = new DocumentFragment(); f._doc = state.document; this._content = f; } return this._content; }
}
export class HTMLSlotElement extends HTMLElement {
  get name() { return this.getAttribute("name") ?? ""; } set name(v) { this.setAttribute("name", v); }
  assignedNodes(options) { return slotAssigned(this, !!options?.flatten); }
  assignedElements(options) { return slotAssigned(this, !!options?.flatten).filter(n => n.nodeType === 1); }
  assign() {}
}
/** <details> and <summary>: the open attribute and the asynchronous toggle event. */
export class HTMLDetailsElement extends HTMLElement {
  get open() { return this.hasAttribute("open"); } set open(v) { this.toggleAttribute("open", !!v); }
  get name() { return this.getAttribute("name") ?? ""; } set name(v) { this.setAttribute("name", v); }
  _attrReaction(name, old, value) {
    if (name !== "open") return;
    const was = old !== null, now = value !== null;
    if (was === now) return;
    this._toggleQueued ??= { oldState: was ? "open" : "closed" };
    if (this._toggleQueued.pending) return;
    this._toggleQueued.pending = true;
    queueMicrotask(() => {
      const q = this._toggleQueued; this._toggleQueued = null;
      this.dispatchEvent(new ToggleEvent("toggle", { oldState: q.oldState, newState: this.open ? "open" : "closed" }));
    });
    if (now && this.name) for (const d of queryAll(this.getRootNode(), "details", null, false)) if (d !== this && d.name === this.name && d.open) d.open = false;
  }
}
export class HTMLSummaryElement extends HTMLElement {
  _activation() {
    const d = this.parentElement;
    if (d?.localName !== "details" || d._kids.find(k => k.localName === "summary") !== this) return null;
    return { run: () => { d.open = !d.open; } };
  }
}
export class HTMLDialogElement extends HTMLElement {
  returnValue = ""; _modal = false;
  get open() { return this.hasAttribute("open"); } set open(v) { this.toggleAttribute("open", !!v); }
  show() { if (this.open) { if (this._modal) throw dom("The dialog is already open as a modal dialog, and therefore cannot be opened as a non-modal dialog.", "InvalidStateError"); return; } this.setAttribute("open", ""); this._previous = this._doc._focused; this._focusInside(); }
  showModal() {
    if (this.open) { if (!this._modal) throw dom("The dialog is already open as a non-modal dialog, and therefore cannot be opened as a modal dialog.", "InvalidStateError"); return; }
    if (!this._connected) throw dom("The element is not in a document.", "InvalidStateError");
    this._previous = this._doc._focused;
    this.setAttribute("open", ""); this._modal = true; this._doc._modals.push(this);
    this._focusInside();
  }
  _focusInside() {
    const first = queryAll(this, "*", null, false).find(e => e.hasAttribute("autofocus") && e._focusable?.()) ?? queryAll(this, "*", null, false).find(e => e._focusable?.() && e.tabIndex >= 0);
    first?.focus();
  }
  close(value) {
    if (!this.open) return;
    if (value !== undefined) this.returnValue = String(value);
    this.removeAttribute("open");
    const doc = this._doc; doc._modals = doc._modals.filter(d => d !== this); this._modal = false;
    const back = this._previous; this._previous = null;
    if (back?._connected) back.focus();
    queueMicrotask(() => this.dispatchEvent(new Event("close")));
  }
  requestClose(value) { const cancel = new Event("cancel", { cancelable: true }); this.dispatchEvent(cancel); if (!cancel.defaultPrevented) this.close(value); }
}
/** <canvas>: a 2D context that records what was drawn (ctx.calls) and measures text as 6 pixels per character. */
export class HTMLCanvasElement extends HTMLElement {
  get width() { const n = parseInt(this.getAttribute("width"), 10); return n >= 0 ? n : 300; } set width(v) { this.setAttribute("width", String(v)); this._ctx?.calls.splice(0); }
  get height() { const n = parseInt(this.getAttribute("height"), 10); return n >= 0 ? n : 150; } set height(v) { this.setAttribute("height", String(v)); this._ctx?.calls.splice(0); }
  getContext(kind) {
    if (kind !== "2d") return null;
    if (this._ctx) return this._ctx;
    const calls = [], canvas = this;
    const target = { calls, canvas, font: "10px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, textAlign: "start", textBaseline: "alphabetic", globalAlpha: 1, lineDash: [],
      measureText: text => ({ width: String(text).length * 6 }), getLineDash() { return this.lineDash; }, setLineDash(d) { this.lineDash = [...d]; calls.push(["setLineDash", [...d]]); },
      createLinearGradient: () => ({ addColorStop() {} }), getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) };
    this._ctx = new Proxy(target, { get: (t, p) => (p in t ? t[p] : typeof p === "string" ? (...args) => { calls.push([p, args]); } : undefined), set: (t, p, v) => { t[p] = v; return true; } });
    return this._ctx;
  }
  toDataURL() { return "data:image/png;base64,"; }
  toBlob(cb) { queueMicrotask(() => cb(new Blob([], { type: "image/png" }))); }
}
export class HTMLAnchorElement extends HTMLElement {
  get href() { const v = this.getAttribute("href"); if (v === null) return ""; try { return new URL(v, this._doc.baseURI).href; } catch { return v; } } set href(v) { this.setAttribute("href", v); }
  get origin() { try { return new URL(this.href).origin; } catch { return ""; } }
  get pathname() { try { return new URL(this.href).pathname; } catch { return ""; } }
  get hash() { try { return new URL(this.href).hash; } catch { return ""; } }
  get search() { try { return new URL(this.href).search; } catch { return ""; } }
  get protocol() { try { return new URL(this.href).protocol; } catch { return ""; } }
  get host() { try { return new URL(this.href).host; } catch { return ""; } }
  get text() { return this.textContent; } set text(v) { this.textContent = v; }
  get relList() { return this.classList.constructor === Object ? [] : new (this.classList.constructor)(this, "rel"); }
  /** Where a click would have gone (there is no navigation here); tests read it. */
  _activation() { return this.hasAttribute("href") ? { run: () => { this._doc._navigations = [...(this._doc._navigations ?? []), { href: this.href, target: this.target }]; } } : null; }
}
reflect(HTMLAnchorElement, ["target"], ["rel"], ["download"], ["hreflang"], ["type"], ["referrerPolicy", "referrerpolicy"]);
export class HTMLImageElement extends HTMLElement {
  get complete() { return true; } get naturalWidth() { return 0; } get naturalHeight() { return 0; }
  get width() { return Number(this.getAttribute("width")) || 0; } set width(v) { this.setAttribute("width", String(v)); }
  get height() { return Number(this.getAttribute("height")) || 0; } set height(v) { this.setAttribute("height", String(v)); }
  decode() { return Promise.resolve(); }
}
reflect(HTMLImageElement, ["src"], ["alt"], ["loading"], ["srcset"], ["sizes"], ["decoding"]);
export class HTMLProgressElement extends HTMLElement {
  get max() { const n = Number(this.getAttribute("max")); return n > 0 ? n : 1; } set max(v) { this.setAttribute("max", String(v)); }
  get value() { const n = Number(this.getAttribute("value")); return this.hasAttribute("value") && Number.isFinite(n) ? Math.min(Math.max(n, 0), this.max) : 0; } set value(v) { this.setAttribute("value", String(v)); }
  get position() { return this.hasAttribute("value") ? this.value / this.max : -1; }
  get labels() { return NodeList.from([]); }
}
export class HTMLStyleElement extends HTMLElement { get sheet() { return null; } }
export class HTMLScriptElement extends HTMLElement {}
export class HTMLLinkElement extends HTMLElement {}
export class HTMLBodyElement extends HTMLElement {}
export class HTMLHeadElement extends HTMLElement {}
export class HTMLHtmlElement extends HTMLElement {}
export class HTMLDivElement extends HTMLElement {}
export class HTMLSpanElement extends HTMLElement {}
export class HTMLParagraphElement extends HTMLElement {}
export class HTMLPreElement extends HTMLElement {}
export class HTMLUListElement extends HTMLElement {}
export class HTMLOListElement extends HTMLElement {}
export class HTMLLIElement extends HTMLElement {}
export class HTMLTableElement extends HTMLElement {}
export class HTMLHeadingElement extends HTMLElement {}
export class HTMLLegendElement extends HTMLElement {}
export class HTMLIFrameElement extends HTMLElement {}
export class SVGElement extends Element {
  get className() { return { baseVal: this.getAttribute("class") ?? "", animVal: this.getAttribute("class") ?? "" }; }
  set className(v) { this.setAttribute("class", v); }
  get ownerSVGElement() { for (let p = this.parentElement; p; p = p.parentElement) if (p.localName === "svg") return p; return null; }
  focus() {} blur() {}
  getBBox() { return { x: 0, y: 0, width: 0, height: 0 }; }
}

const set = (tags, cls) => tags.forEach(t => tagClasses.set(t, cls));
tagClasses.set("template", HTMLTemplateElement); tagClasses.set("slot", HTMLSlotElement); tagClasses.set("details", HTMLDetailsElement); tagClasses.set("summary", HTMLSummaryElement);
tagClasses.set("dialog", HTMLDialogElement); tagClasses.set("canvas", HTMLCanvasElement); tagClasses.set("a", HTMLAnchorElement); tagClasses.set("img", HTMLImageElement);
tagClasses.set("progress", HTMLProgressElement); tagClasses.set("style", HTMLStyleElement); tagClasses.set("script", HTMLScriptElement); tagClasses.set("link", HTMLLinkElement);
tagClasses.set("body", HTMLBodyElement); tagClasses.set("head", HTMLHeadElement); tagClasses.set("html", HTMLHtmlElement); tagClasses.set("div", HTMLDivElement); tagClasses.set("span", HTMLSpanElement);
tagClasses.set("p", HTMLParagraphElement); tagClasses.set("pre", HTMLPreElement); tagClasses.set("ul", HTMLUListElement); tagClasses.set("ol", HTMLOListElement); tagClasses.set("li", HTMLLIElement);
tagClasses.set("table", HTMLTableElement); tagClasses.set("legend", HTMLLegendElement); tagClasses.set("iframe", HTMLIFrameElement); set(["h1", "h2", "h3", "h4", "h5", "h6"], HTMLHeadingElement);
tagClasses.set("#unknown", HTMLUnknownElement); tagClasses.set("#svg", SVGElement);
export const classes = { HTMLUnknownElement, HTMLTemplateElement, HTMLSlotElement, HTMLDetailsElement, HTMLSummaryElement, HTMLDialogElement, HTMLCanvasElement, HTMLAnchorElement, HTMLImageElement, HTMLProgressElement, HTMLStyleElement, HTMLScriptElement, HTMLLinkElement, HTMLBodyElement, HTMLHeadElement, HTMLHtmlElement, HTMLDivElement, HTMLSpanElement, HTMLParagraphElement, HTMLPreElement, HTMLUListElement, HTMLOListElement, HTMLLIElement, HTMLTableElement, HTMLHeadingElement, HTMLLegendElement, HTMLIFrameElement, SVGElement };
