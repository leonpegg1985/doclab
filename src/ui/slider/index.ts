import { DlFormElement } from "../form-element";
import html from "./slider.html?raw";
import css from "./slider.css?raw";

const PASS = ["min", "max", "step"] as const;

/**
 * <dl-slider name="budget" min="256" max="4096" step="256" value="2048" show-value unit=" tokens"></dl-slider>
 * A slider for a number. Attributes: min (default 0), max (default 100), step, value (the starting value), name, label, disabled, show-value (the number
 * is shown beside the slider), unit (text after that number), invalid. Parts: box, range, output. Events: input (while dragging) and change (on release).
 * Arrow keys, Home, End and Page Up/Down work as on a native slider.
 */
export class DlSlider extends DlFormElement {
  static override tag = "dl-slider";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "value", "show-value", "unit", ...PASS] as const;

  #pending: string | null = null;

  override get value(): string { return this.rendered ? this.#range.value : this.#pending ?? this.str("value"); }
  override set value(value: string) {
    this.markDirty();
    if (!this.rendered) { this.#pending = String(value); return; }
    this.#range.value = String(value);
    this.update();
  }
  get valueAsNumber(): number { return this.#range.valueAsNumber; }
  set valueAsNumber(value: number) { this.value = String(value); }

  override control(): HTMLInputElement | null { return this.rendered ? this.#range : null; }
  get #range(): HTMLInputElement { return this.$<HTMLInputElement>("input"); }

  override ready(): void {
    const range = this.#range;
    this.bindControl(range);
    this.paint();                                   // min, max and step first, so the starting value is not clamped by the defaults
    if (this.#pending !== null) range.value = this.#pending;
    range.addEventListener("input", () => this.#show());
  }

  override paint(): void {
    const range = this.#range;
    for (const name of PASS) {
      const value = this.getAttribute(name);
      if (value === null) range.removeAttribute(name); else range.setAttribute(name, value);
    }
    if (!this.dirty) range.value = this.str("value");        // "" gives the middle, like a native slider without a value
    this.#show();
  }

  override resetValue(): void { this.#range.value = this.str("value"); }

  #show(): void {
    const out = this.$<HTMLOutputElement>("output");
    out.hidden = !this.bool("show-value");
    out.textContent = this.#range.value + this.str("unit");
  }
}

DlSlider.define();
