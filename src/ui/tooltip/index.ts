import { DlElement } from "../element";
import { uid } from "../element/id";
import { placePopup } from "../element/position";
import { closePopup, initPopup, isPopupOpen, openPopup } from "../element/popup";
import html from "./tooltip.html?raw";
import css from "./tooltip.css?raw";

export type Placement = "top" | "bottom" | "left" | "right";

/**
 * <dl-icon-button id="save" icon="download" label="Save"></dl-icon-button>
 * <dl-tooltip for="save">Save the document</dl-tooltip>
 * A short hint that appears when the pointer rests on an element or the element gets keyboard focus. It points at the element whose id is in `for`
 * (in the same document or shadow root), or at its own parent element when `for` is missing. It is shown in the top layer, so no scrolling area or
 * overflow clips it, and it moves to the other side when there is no room. It hides on leave, blur, Escape or a click, and does not react to touch.
 * The target gets aria-describedby pointing at it.
 * Attributes: for, placement ("top" default, "bottom", "left", "right"), delay (milliseconds before it appears on hover, default 400; focus shows it at once), disabled.
 * Methods: show(), hide(). Parts: tip.
 */
export class DlTooltip extends DlElement {
  static override tag = "dl-tooltip";
  static override html = html;
  static override css = css;
  static override observed = ["for", "disabled"] as const;

  #listeners: AbortController | null = null;
  #attached: HTMLElement | null = null;
  #timer = 0;

  get placement(): Placement {
    const p = this.str("placement", "top");
    return p === "bottom" || p === "left" || p === "right" ? p : "top";
  }
  set placement(value: Placement) { this.setStr("placement", value); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  /** The element the tooltip describes. */
  get target(): HTMLElement | null {
    const id = this.getAttribute("for");
    if (id === null) return this.parentElement;
    return (this.getRootNode() as Document | ShadowRoot).getElementById(id);
  }
  get visible(): boolean { return isPopupOpen(this.#tip); }
  get #tip(): HTMLElement { return this.$("div.tip"); }

  override ready(): void {
    this.setAttribute("role", "tooltip");
    initPopup(this.#tip);
  }
  override connected(): void {
    this.#attach();
    if (!this.#attached) requestAnimationFrame(() => this.#attach());   // the target may come later in the page
    document.addEventListener("keydown", event => { if (event.key === "Escape") this.hide(); }, { signal: this.signal });
    document.addEventListener("scroll", () => this.hide(), { signal: this.signal, capture: true });
  }
  override disconnected(): void { this.hide(); this.#detach(); }
  override attributeChanged(name: string): void {
    if (name === "for") { this.#detach(); this.#attach(); }
    if (name === "disabled" && this.disabled) this.hide();
  }

  show(): void {
    const target = this.#attached ?? this.target;
    if (!target || this.disabled || !(this.textContent ?? "").trim()) return;
    openPopup(this.#tip);
    placePopup(this.#tip, target, { side: this.placement, gap: 6, margin: 8 });
  }
  hide(): void {
    window.clearTimeout(this.#timer);
    closePopup(this.#tip);
  }

  #attach(): void {
    const target = this.target;
    if (!target || target === this.#attached) return;
    this.#attached = target;
    this.#listeners = new AbortController();
    const signal = this.#listeners.signal;
    let pointer = false;                                   // focus that came from a click does not show the tip
    target.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") { window.clearTimeout(this.#timer); this.#timer = window.setTimeout(() => this.show(), this.num("delay", 400)); } }, { signal });
    target.addEventListener("pointerleave", () => this.hide(), { signal });
    target.addEventListener("pointerdown", () => { pointer = true; this.hide(); }, { signal });
    target.addEventListener("focusin", () => { if (!pointer) this.show(); }, { signal });
    target.addEventListener("focusout", () => { pointer = false; this.hide(); }, { signal });
    if (!this.id) this.id = uid("tooltip");
    const ids = new Set((target.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean));
    ids.add(this.id);
    target.setAttribute("aria-describedby", [...ids].join(" "));
  }
  #detach(): void {
    this.#listeners?.abort();
    this.#listeners = null;
    const target = this.#attached;
    if (target && this.id) {
      const ids = (target.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(id => id && id !== this.id);
      if (ids.length) target.setAttribute("aria-describedby", ids.join(" ")); else target.removeAttribute("aria-describedby");
    }
    this.#attached = null;
  }

}

DlTooltip.define();
