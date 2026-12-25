import { DlFormElement } from "../form-element";
import html from "./textarea.html?raw";
import css from "./textarea.css?raw";

const PASS = ["placeholder", "minlength", "maxlength", "autocomplete", "spellcheck", "autocapitalize", "wrap", "enterkeyhint"] as const;

/**
 * <dl-textarea name="message" rows="3" autogrow max-rows="8" enter="submit"></dl-textarea>
 * A multi-line text field. Attributes: value (the starting value), placeholder, name, label, disabled, readonly, required, minlength, maxlength, rows,
 * autogrow (grows with its text up to max-rows, default 8), resize ("none" to switch the handle off), enter ("submit": Enter sends dl-submit,
 * Shift+Enter adds a line), invalid. Parts: box, textarea. Events: input, change, and dl-submit.
 */
export class DlTextarea extends DlFormElement {
  static override tag = "dl-textarea";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "value", "readonly", "rows", "autogrow", "max-rows", ...PASS] as const;

  #pending: string | null = null;

  get placeholder(): string { return this.str("placeholder"); }
  set placeholder(value: string) { this.setStr("placeholder", value); }
  get readOnly(): boolean { return this.bool("readonly"); }
  set readOnly(on: boolean) { this.setBool("readonly", on); }
  get rows(): number { return this.num("rows", 3); }
  set rows(value: number) { this.setStr("rows", String(value)); }

  override get value(): string { return this.rendered ? this.#area.value : this.#pending ?? this.str("value"); }
  override set value(value: string) {
    this.markDirty();
    if (!this.rendered) { this.#pending = String(value); return; }
    this.#area.value = String(value);
    this.update();
  }
  select(): void { this.#area.select(); }

  override control(): HTMLTextAreaElement | null { return this.rendered ? this.#area : null; }
  get #area(): HTMLTextAreaElement { return this.$<HTMLTextAreaElement>("textarea"); }

  override ready(): void {
    const area = this.#area;
    this.bindControl(area);
    area.value = this.#pending ?? this.str("value");
    area.addEventListener("input", () => this.#grow());
    area.addEventListener("keydown", event => {
      if (this.str("enter") !== "submit" || event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      this.emit("dl-submit", { value: area.value });
    });
  }

  override paint(): void {
    const area = this.#area;
    for (const name of PASS) {
      const value = this.getAttribute(name);
      if (value === null) area.removeAttribute(name); else area.setAttribute(name, value);
    }
    area.readOnly = this.readOnly;
    area.rows = this.rows;
    if (!this.dirty) area.value = this.str("value");
    this.#grow();
  }

  override resetValue(): void { this.#area.value = this.str("value"); }

  /** autogrow: the height follows the text, up to max-rows lines */
  #grow(): void {
    const area = this.#area;
    if (!this.bool("autogrow")) { area.style.height = ""; return; }
    area.style.height = "auto";
    const style = getComputedStyle(area);
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
    const chrome = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const max = line * this.num("max-rows", 8) + chrome;
    area.style.height = `${Math.min(area.scrollHeight, max)}px`;
  }
}

DlTextarea.define();
