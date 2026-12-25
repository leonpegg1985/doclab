import { DlElement } from "../element";
import "../icon";
import html from "./tag.html?raw";
import css from "./tag.css?raw";

export type TagVariant = "neutral" | "accent" | "ok" | "warn" | "danger";

/**
 * <dl-tag variant="ok">active</dl-tag>   <dl-tag removable>wasm</dl-tag>
 * A small label for a status, a permission or a keyword. Attributes: variant ("neutral" by default, "accent", "ok", "warn", "danger"), removable (adds a ✕ button),
 * remove-label (that button's accessible name, default "Remove"). Slots: default, "start" (an icon). Parts: tag, label, remove.
 * Events: dl-remove (cancelable) when ✕ is pressed; unless a listener calls preventDefault() the tag removes itself.
 */
export class DlTag extends DlElement {
  static override tag = "dl-tag";
  static override html = html;
  static override css = css;
  static override observed = ["removable", "remove-label"] as const;

  get variant(): TagVariant { return this.str("variant", "neutral") as TagVariant; }
  set variant(value: TagVariant) { this.setStr("variant", value); }
  get removable(): boolean { return this.bool("removable"); }
  set removable(on: boolean) { this.setBool("removable", on); }

  override ready(): void {
    this.$(".x").addEventListener("click", () => { if (this.emit("dl-remove", undefined, { cancelable: true })) this.remove(); });
  }

  override update(): void {
    const x = this.$(".x");
    x.hidden = !this.removable;
    x.setAttribute("aria-label", this.str("remove-label", "Remove"));
  }
}

DlTag.define();
