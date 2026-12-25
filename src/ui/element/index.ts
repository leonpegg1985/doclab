import html from "./element.html?raw";
import css from "./element.css?raw";
import globalCss from "./global.css?raw";

type ElementClass = typeof DlElement;

const templates = new Map<ElementClass, HTMLTemplateElement>();
const sheets = new Map<string, CSSStyleSheet>();
/** The shared styles (global.css) as one constructable stylesheet, adopted by every element. null where adoptedStyleSheets is not supported. */
export let globalStyles: CSSStyleSheet | null = null;
const canAdopt = typeof CSSStyleSheet !== "undefined" && "replaceSync" in CSSStyleSheet.prototype && "adoptedStyleSheets" in Document.prototype;

function sheetFor(text: string): CSSStyleSheet {
  let sheet = sheets.get(text);
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(text); sheets.set(text, sheet); }
  return sheet;
}
if (canAdopt) globalStyles = sheetFor(globalCss);

/**
 * The base of every DocLab element.
 *
 * A component is a folder with index.ts, <name>.html and <name>.css. Its class extends DlElement and sets:
 *   static tag      the element name, e.g. "dl-button"
 *   static html     the shadow DOM template (imported from <name>.html)
 *   static css      the component's styles (imported from <name>.css); they come after the shared styles in global.css
 *   static observed attribute names that call update() when they change
 * and then overrides any of the lifecycle methods below. Call Component.define() once to register the tag.
 *
 * Lifecycle, in order: the constructor creates the shadow root (nothing else; subclass fields are not set yet) ->
 * connectedCallback renders the template once -> ready() runs once -> update() runs -> connected() runs.
 * After that every change of an observed attribute calls attributeChanged(), which calls update() unless overridden.
 * Make update() safe to call at any time: it should copy the element's attributes into its shadow DOM.
 */
export class DlElement extends HTMLElement {
  static tag = "dl-element";
  static html: string = html;
  static css: string = css;
  static observed: readonly string[] = [];
  /** true when focusing the element should focus the control inside it */
  static delegatesFocus = false;

  static get observedAttributes(): string[] { return [...this.observed]; }

  /** The shared stylesheet every element adopts. Edit it (replaceSync, insertRule) to restyle all elements at once. */
  static get globalStyles(): CSSStyleSheet | null { return globalStyles; }

  /** Registers the element name (once; calling it again is harmless). */
  static define(this: ElementClass): void {
    if (!customElements.get(this.tag)) customElements.define(this.tag, this);
  }

  readonly root: ShadowRoot;
  #rendered = false;
  #abort: AbortController | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: (this.constructor as ElementClass).delegatesFocus });
  }

  connectedCallback(): void {
    this.#abort = new AbortController();
    if (!this.#rendered) {
      this.#render();
      this.#rendered = true;
      this.ready();
    }
    this.update();
    this.connected();
  }

  disconnectedCallback(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.disconnected();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (this.#rendered && oldValue !== newValue) this.attributeChanged(name, oldValue, newValue);
  }

  /** Runs once, after the template is in the shadow root. Find nodes and add listeners here. */
  ready(): void {}
  /** Copies attributes into the shadow DOM. Runs after ready() and after every change of an observed attribute. */
  update(): void {}
  /** Runs every time the element is added to a page. */
  connected(): void {}
  /** Runs every time the element is removed from a page. */
  disconnected(): void {}
  /** An observed attribute changed (only after the element has rendered). */
  attributeChanged(_name: string, _oldValue: string | null, _newValue: string | null): void { this.update(); }

  /** True once the template is in the shadow root (so $() and the shadow DOM can be used). */
  get rendered(): boolean { return this.#rendered; }

  /** Aborted when the element leaves the page: pass it to addEventListener on the document or window so listeners are removed. */
  get signal(): AbortSignal {
    this.#abort ??= new AbortController();
    return this.#abort.signal;
  }

  /** The element in the shadow DOM that matches the selector (throws when the template lacks it). */
  $<T extends Element = HTMLElement>(selector: string): T {
    const found = this.root.querySelector<T>(selector);
    if (!found) throw new Error(`${this.localName}: the template has no "${selector}"`);
    return found;
  }
  $$<T extends Element = HTMLElement>(selector: string): T[] { return [...this.root.querySelectorAll<T>(selector)]; }

  /** Dispatches a CustomEvent that bubbles out of the shadow DOM. Returns false when a listener called preventDefault(). */
  emit<T = undefined>(type: string, detail?: T, init: CustomEventInit<T> = {}): boolean {
    return this.dispatchEvent(new CustomEvent<T>(type, { bubbles: true, composed: true, detail, ...init }));
  }

  /* attribute helpers */
  bool(name: string): boolean { return this.hasAttribute(name); }
  setBool(name: string, on: boolean): void { this.toggleAttribute(name, on); }
  str(name: string, fallback = ""): string { return this.getAttribute(name) ?? fallback; }
  setStr(name: string, value: string | null): void { value === null ? this.removeAttribute(name) : this.setAttribute(name, value); }
  num(name: string, fallback = 0): number {
    const n = Number(this.getAttribute(name));
    return this.hasAttribute(name) && Number.isFinite(n) ? n : fallback;
  }

  #render(): void {
    const ctor = this.constructor as ElementClass;
    let template = templates.get(ctor);
    if (!template) {
      template = document.createElement("template");
      template.innerHTML = ctor.html;
      templates.set(ctor, template);
    }
    // the shared styles first (one stylesheet object for every element), then the element's own
    if (canAdopt) this.root.adoptedStyleSheets = [globalStyles!, sheetFor(ctor.css)];
    else for (const text of [globalCss, ctor.css]) { const style = document.createElement("style"); style.textContent = text; this.root.append(style); }
    this.root.append(template.content.cloneNode(true));
  }
}

DlElement.define();
