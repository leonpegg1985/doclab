import { DlElement } from "../element";
import html from "./menu-item.html?raw";
import css from "./menu-item.css?raw";

/**
 * <dl-menu-item value="rename">Rename</dl-menu-item>
 * An entry of a <dl-menu>. Slots: default (the label) and "icon". Parts: item. Attributes: value, disabled, danger.
 * Events: dl-select, with detail { value } (the value attribute, or the label when there is none).
 */
export class DlMenuItem extends DlElement {
  static override tag = "dl-menu-item";
  static override html = html;
  static override css = css;
  static override observed = ["disabled"] as const;

  get value(): string { return this.str("value", (this.textContent ?? "").trim()); }
  set value(v: string) { this.setStr("value", v); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }

  /** Chooses the item, as a click or Enter would. */
  select(): void {
    if (!this.disabled) this.emit("dl-select", { value: this.value });
  }

  override ready(): void {
    if (!this.hasAttribute("role")) this.setAttribute("role", "menuitem");
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    this.addEventListener("click", () => this.select());
    this.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.select(); }
    });
  }

  override update(): void {
    this.setAttribute("aria-disabled", String(this.disabled));
  }
}

DlMenuItem.define();
