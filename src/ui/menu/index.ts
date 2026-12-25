import { DlElement } from "../element";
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
 * The popup is positioned against the window, so scrolling containers do not clip it.
 */
export class DlMenu extends DlElement {
  static override tag = "dl-menu";
  static override html = html;
  static override css = css;
  static override observed = ["open", "align"] as const;

  #outside: AbortController | null = null;

  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  get align(): "start" | "end" { return this.str("align") === "end" ? "end" : "start"; }
  set align(value: "start" | "end") { this.setStr("align", value); }

  toggle(force?: boolean): void { this.open = force ?? !this.open; }
  close(): void { this.open = false; }

  override ready(): void {
    this.$(".trigger").addEventListener("click", () => this.toggle());
    this.addEventListener("dl-select", () => { this.close(); this.#trigger()?.focus(); });
    this.$(".popup").addEventListener("keydown", event => this.#onKey(event));
    this.$(".trigger").addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); this.open = true; this.#focusItem(event.key === "ArrowUp" ? -1 : 0); }
    });
  }

  override update(): void {
    const popup = this.$(".popup"), wasOpen = !popup.hidden;
    popup.hidden = !this.open;
    this.#trigger()?.setAttribute("aria-haspopup", "menu");
    this.#trigger()?.setAttribute("aria-expanded", String(this.open));
    if (this.open === wasOpen) return;
    if (this.open) {
      this.#position();
      this.#focusItem(0);
      this.#outside = new AbortController();
      const stop = AbortSignal.any([this.#outside.signal, this.signal]);
      document.addEventListener("pointerdown", event => { if (!event.composedPath().includes(this)) this.close(); }, { signal: stop });
      addEventListener("resize", () => this.close(), { signal: stop });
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
    switch (event.key) {
      case "ArrowDown": event.preventDefault(); items[(at + 1) % items.length]?.focus(); break;
      case "ArrowUp": event.preventDefault(); items[(at <= 0 ? items.length : at) - 1]?.focus(); break;
      case "Home": event.preventDefault(); items[0]?.focus(); break;
      case "End": event.preventDefault(); items.at(-1)?.focus(); break;
      case "Escape": event.preventDefault(); this.close(); this.#trigger()?.focus(); break;
      case "Tab": this.close(); break;
    }
  }

  #position(): void {
    const anchor = this.$(".trigger").getBoundingClientRect(), popup = this.$(".popup");
    for (const side of ["top", "left", "right", "bottom"] as const) popup.style[side] = "";
    popup.style.minWidth = `${Math.max(160, anchor.width)}px`;
    const box = popup.getBoundingClientRect(), gap = 4;
    const flip = anchor.bottom + gap + box.height > innerHeight && anchor.top - gap - box.height > 0;
    popup.style.top = `${flip ? anchor.top - gap - box.height : anchor.bottom + gap}px`;
    if (this.align === "end") popup.style.right = `${Math.max(0, innerWidth - anchor.right)}px`;
    else popup.style.left = `${Math.max(0, Math.min(anchor.left, innerWidth - box.width))}px`;
  }
}

DlMenu.define();
