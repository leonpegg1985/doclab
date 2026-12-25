import { DlElement } from "../element";
import { dismissOn } from "../element/dismiss";
import { TypeAhead, isPrintable, navigate } from "../element/keys";
import { placePopup } from "../element/position";
import { closePopup, initPopup, isPopupOpen, openPopup } from "../element/popup";
import html from "./menu.html?raw";
import css from "./menu.css?raw";

const ITEMS = "dl-menu-item:not([disabled])";

/**
 * <dl-menu align="end">
 *   <dl-button slot="trigger">Actions ▾</dl-button>
 *   <dl-menu-item value="rename">Rename</dl-menu-item>
 *   <hr>
 *   <dl-menu-item value="delete" danger>Delete</dl-menu-item>
 * </dl-menu>
 * Slots: "trigger" (the control that opens the menu) and default (the <dl-menu-item> entries, and <hr> separators). Parts: menu, trigger, popup.
 * Attributes: open, align ("start" or "end", the edge of the trigger the menu lines up with).
 * Keys: Arrow Up/Down, Home and End move between entries, Escape closes and returns to the trigger, Tab closes.
 * Events: dl-toggle, with detail { open }; entries send dl-select, and the menu closes after one.
 * The popup is drawn in the browser's top layer (so no scrolling container clips it and it stays above dialogs and panels) and is positioned against the window;
 * it closes when the page scrolls. Typing letters jumps to the next entry that starts with them (type-ahead). Entries can be checkable: see <dl-menu-item>.
 */
export class DlMenu extends DlElement {
  static override tag = "dl-menu";
  static override html = html;
  static override css = css;
  static override observed = ["open", "align"] as const;

  #outside: AbortController | null = null;
  #ahead = new TypeAhead();

  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  get align(): "start" | "end" { return this.str("align") === "end" ? "end" : "start"; }
  set align(value: "start" | "end") { this.setStr("align", value); }

  toggle(force?: boolean): void { this.open = force ?? !this.open; }
  close(): void { this.open = false; }

  override ready(): void {
    initPopup(this.$(".popup"));
    this.$(".trigger").addEventListener("click", () => this.toggle());
    this.addEventListener("dl-select", () => { this.close(); this.#trigger()?.focus(); });
    this.$(".popup").addEventListener("keydown", event => this.#onKey(event));
    this.$(".trigger").addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); this.open = true; this.#focusItem(event.key === "ArrowUp" ? -1 : 0); }
    });
  }

  override update(): void {
    const popup = this.$(".popup"), wasOpen = isPopupOpen(popup);
    if (this.open !== wasOpen) { if (this.open) openPopup(popup); else closePopup(popup); }
    this.#trigger()?.setAttribute("aria-haspopup", "menu");
    this.#trigger()?.setAttribute("aria-expanded", String(this.open));
    if (this.open === wasOpen) return;
    if (this.open) {
      this.#position();
      this.#focusItem(0);
      this.#outside = new AbortController();
      const stop = AbortSignal.any([this.#outside.signal, this.signal]);
      dismissOn(this, () => this.close(), stop, { escape: false });
      addEventListener("resize", () => this.close(), { signal: stop });
      document.addEventListener("scroll", event => { if (!event.composedPath().includes(this)) this.close(); }, { signal: stop, capture: true });
    } else {
      this.#outside?.abort();
      this.#outside = null;
    }
    this.emit("dl-toggle", { open: this.open });
  }

  override disconnected(): void { this.#outside?.abort(); this.#outside = null; }

  #trigger(): HTMLElement | null { return this.querySelector<HTMLElement>(':scope > [slot="trigger"]'); }
  #items(): HTMLElement[] { return [...this.querySelectorAll<HTMLElement>(`:scope > ${ITEMS}`)]; }

  #focusItem(index: number): void {
    const items = this.#items();
    if (items.length) items.at(index < 0 ? index : Math.min(index, items.length - 1))?.focus();
  }

  #onKey(event: KeyboardEvent): void {
    const items = this.#items(), active = (this.getRootNode() as Document | ShadowRoot).activeElement, at = items.findIndex(item => item === active);
    const next = navigate({ key: event.key, current: at, count: items.length });
    if (next !== null) { event.preventDefault(); items[next]?.focus(); return; }
    if (event.key === "Escape") { event.preventDefault(); this.close(); this.#trigger()?.focus(); }
    else if (event.key === "Tab") this.close();
    else if (isPrintable(event)) {
      event.preventDefault();
      const found = this.#ahead.search(event.key, items.map(item => item.textContent ?? ""), at);
      if (found >= 0) items[found]?.focus();
    }
  }

  #position(): void {
    const trigger = this.$(".trigger"), popup = this.$(".popup");
    popup.style.minWidth = `${Math.max(160, trigger.getBoundingClientRect().width)}px`;
    placePopup(popup, trigger, { side: "bottom", align: this.align, gap: 4, margin: 4 });
  }
}

DlMenu.define();
