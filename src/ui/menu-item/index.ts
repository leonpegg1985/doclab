import { DlElement } from "../element";
import "../icon";
import html from "./menu-item.html?raw";
import css from "./menu-item.css?raw";

/**
 * <dl-menu-item value="rename">Rename</dl-menu-item>   <dl-menu-item type="checkbox" checked>Show hidden</dl-menu-item>
 * An entry of a <dl-menu>. Slots: default (the label) and "icon". Parts: item, check. Attributes: value, disabled, danger,
 * type ("checkbox" or "radio" makes it checkable: a check mark shows when `checked` is set), checked, name (radio entries with the same name form a group;
 * choosing one clears the others).
 * Events: dl-select, with detail { value, checked } (the value attribute, or the label when there is none; checked is the new state of a checkable entry, else false).
 */
export class DlMenuItem extends DlElement {
  static override tag = "dl-menu-item";
  static override html = html;
  static override css = css;
  static override observed = ["disabled", "type", "checked"] as const;

  get value(): string { return this.str("value", (this.textContent ?? "").trim()); }
  set value(v: string) { this.setStr("value", v); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get checked(): boolean { return this.bool("checked"); }
  set checked(on: boolean) { this.setBool("checked", on); }
  get checkable(): "checkbox" | "radio" | null { const t = this.getAttribute("type"); return t === "checkbox" || t === "radio" ? t : null; }

  /** Chooses the item, as a click or Enter would. */
  select(): void {
    if (this.disabled) return;
    const kind = this.checkable;
    if (kind === "checkbox") this.checked = !this.checked;
    else if (kind === "radio" && !this.checked) {
      this.checked = true;
      for (const other of this.parentElement?.querySelectorAll<DlMenuItem>(":scope > dl-menu-item[type=radio]") ?? []) {
        if (other !== this && other.getAttribute("name") === this.getAttribute("name")) other.checked = false;
      }
    }
    this.emit("dl-select", { value: this.value, checked: kind ? this.checked : false });
  }

  override ready(): void {
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    this.addEventListener("click", () => this.select());
    this.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.select(); }
    });
  }

  override update(): void {
    const kind = this.checkable;
    this.setAttribute("role", kind === "checkbox" ? "menuitemcheckbox" : kind === "radio" ? "menuitemradio" : "menuitem");
    if (kind) this.setAttribute("aria-checked", String(this.checked)); else this.removeAttribute("aria-checked");
    this.setAttribute("aria-disabled", String(this.disabled));
  }
}

DlMenuItem.define();
