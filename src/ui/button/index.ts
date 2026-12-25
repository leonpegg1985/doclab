import { DlElement } from "../element";
import html from "./button.html?raw";
import css from "./button.css?raw";

export type ButtonVariant = "default" | "primary" | "danger" | "ghost";
export type ButtonType = "button" | "submit" | "reset";

/**
 * <dl-button variant="primary" type="submit" disabled>Save</dl-button>
 * Slots: default (the label), "start" and "end" (icons). Parts: button.
 * A submit or reset button acts on the form that contains the element.
 */
export class DlButton extends DlElement {
  static override tag = "dl-button";
  static override html = html;
  static override css = css;
  static override observed: readonly string[] = ["disabled", "type"];
  static override delegatesFocus = true;

  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get type(): ButtonType {
    const t = this.str("type", "button");
    return t === "submit" || t === "reset" ? t : "button";
  }
  set type(value: ButtonType) { this.setStr("type", value); }
  get variant(): ButtonVariant { return this.str("variant", "default") as ButtonVariant; }
  set variant(value: ButtonVariant) { this.setStr("variant", value); }

  override ready(): void {
    this.$("button").addEventListener("click", event => {
      if (this.disabled) { event.stopImmediatePropagation(); return; }
      const form = this.closest("form");
      if (this.type === "submit") form?.requestSubmit();
      else if (this.type === "reset") form?.reset();
    });
  }

  override update(): void {
    this.$<HTMLButtonElement>("button").disabled = this.disabled;
  }
}

DlButton.define();
