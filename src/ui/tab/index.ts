import { DlElement } from "../element";
import html from "./tab.html?raw";
import css from "./tab.css?raw";

/**
 * <dl-tab name="models" label="Models">…the panel…</dl-tab>
 * One page of a <dl-tabs>. It is the panel; its label becomes the tab button. Attributes: label, name (defaults to its position),
 * disabled. The parent sets selected. Events: dl-tab-change (label or disabled changed, so the parent redraws its buttons).
 */
export class DlTab extends DlElement {
  static override tag = "dl-tab";
  static override html = html;
  static override css = css;
  static override observed = ["label", "disabled", "selected"] as const;

  get label(): string { return this.str("label", this.str("name")); }
  set label(value: string) { this.setStr("label", value); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get selected(): boolean { return this.bool("selected"); }

  override ready(): void {
    this.setAttribute("role", "tabpanel");
    this.tabIndex = 0;
  }

  override attributeChanged(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChanged(name, oldValue, newValue);
    if (name !== "selected") this.emit("dl-tab-change");
  }
}

DlTab.define();
