import { DlElement } from "../element";
import html from "./spinner.html?raw";
import css from "./spinner.css?raw";

/**
 * <dl-spinner size="20" label="Loading models"></dl-spinner>
 * A turning ring for work of unknown length. Attributes: size (a number of pixels, or any CSS length; default 1.5em), label (announced to screen readers as a status;
 * without it the spinner is decorative). Its colour is --dl-accent, or the `color` you set on it. Parts: svg.
 */
export class DlSpinner extends DlElement {
  static override tag = "dl-spinner";
  static override html = html;
  static override css = css;
  static override observed = ["size", "label"] as const;

  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }

  override update(): void {
    const size = this.str("size");
    if (size) this.style.setProperty("--dl-spinner-size", /^\d+(\.\d+)?$/.test(size) ? `${size}px` : size); else this.style.removeProperty("--dl-spinner-size");
    if (this.label) { this.setAttribute("role", "status"); this.setAttribute("aria-label", this.label); this.removeAttribute("aria-hidden"); }
    else { this.removeAttribute("role"); this.removeAttribute("aria-label"); this.setAttribute("aria-hidden", "true"); }
  }
}

DlSpinner.define();
