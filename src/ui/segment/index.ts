import { DlElement } from "../element";
import html from "./segment.html?raw";
import css from "./segment.css?raw";

/**
 * <dl-segment value="chat" badge="2">Chat</dl-segment>
 * One choice in a <dl-segmented>. Attributes: value (defaults to its text), disabled, badge (a small count or mark; "" or missing hides it).
 * Slots: default (the label) and "icon". Parts: segment, label, badge. The parent sets selected, role and tabindex.
 */
export class DlSegment extends DlElement {
  static override tag = "dl-segment";
  static override html = html;
  static override css = css;
  static override observed = ["badge", "disabled", "selected"] as const;

  get value(): string { return this.getAttribute("value") ?? (this.textContent ?? "").trim(); }
  set value(value: string) { this.setStr("value", value); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get selected(): boolean { return this.bool("selected"); }

  override update(): void {
    const badge = this.$(".badge"), text = this.str("badge");
    badge.hidden = text === "";
    badge.textContent = text;
    this.setAttribute("aria-disabled", String(this.disabled));
  }
}

DlSegment.define();
