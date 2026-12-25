import { DlElement } from "../element";
import html from "./progress.html?raw";
import css from "./progress.css?raw";

/**
 * <dl-progress value="40" max="100" label="Downloading" show-value></dl-progress>
 * A progress bar. Without a value attribute it is indeterminate (a bar sliding back and forth). Attributes: value, max (default 100), label (accessible name),
 * show-value (the percentage in text beside the bar), variant ("ok", "warn", "danger"; accent by default). The bar turns green by itself when value reaches max.
 * Parts: track, bar, value. CSS custom properties: --dl-progress-height (default 8px).
 */
export class DlProgress extends DlElement {
  static override tag = "dl-progress";
  static override html = html;
  static override css = css;
  static override observed = ["value", "max", "label", "show-value"] as const;

  get max(): number { const m = this.num("max", 100); return m > 0 ? m : 100; }
  set max(value: number) { this.setStr("max", String(value)); }
  /** The current value, or null when indeterminate. */
  get value(): number | null { return this.hasAttribute("value") ? Math.min(Math.max(this.num("value", 0), 0), this.max) : null; }
  set value(value: number | null) { this.setStr("value", value === null ? null : String(value)); }
  get indeterminate(): boolean { return this.value === null; }
  /** 0 to 1, or null when indeterminate. */
  get ratio(): number | null { const v = this.value; return v === null ? null : v / this.max; }

  override ready(): void { this.setAttribute("role", "progressbar"); }

  override update(): void {
    const ratio = this.ratio, bar = this.$("div.bar"), out = this.$(".out");
    this.setAttribute("aria-valuemin", "0");
    this.setAttribute("aria-valuemax", String(this.max));
    if (this.label) this.setAttribute("aria-label", this.label); else this.removeAttribute("aria-label");
    if (ratio === null) {
      this.removeAttribute("aria-valuenow");
      bar.style.width = "";
    } else {
      this.setAttribute("aria-valuenow", String(this.value));
      bar.style.width = `${ratio * 100}%`;
    }
    this.toggleAttribute("data-complete", ratio !== null && ratio >= 1);
    out.hidden = !this.bool("show-value") || ratio === null;
    out.textContent = ratio === null ? "" : `${Math.round(ratio * 100)}%`;
  }

  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
}

DlProgress.define();
