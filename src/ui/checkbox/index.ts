import { DlFormElement } from "../form-element";
import type { FormValue } from "../form-element";
import html from "./checkbox.html?raw";
import css from "./checkbox.css?raw";

/**
 * <dl-checkbox name="agree" value="yes" checked>I agree</dl-checkbox>
 * A checkbox with its label in the default slot. Attributes: checked (the starting state), value (what the form submits when checked, default "on"),
 * name, label, disabled, required, indeterminate, invalid. Parts: box, input, mark, label. Events: input, change.
 * The `checked` property is the current state; the attribute is only the default (a form reset goes back to it).
 */
export class DlCheckbox extends DlFormElement {
  static override tag = "dl-checkbox";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "checked", "value", "indeterminate"] as const;

  #pending: boolean | null = null;

  get checked(): boolean { return this.rendered ? this.#input.checked : this.#pending ?? this.bool("checked"); }
  set checked(on: boolean) {
    this.markDirty();
    if (!this.rendered) { this.#pending = !!on; return; }
    this.#input.checked = !!on;
    this.update();
  }
  get indeterminate(): boolean { return this.bool("indeterminate"); }
  set indeterminate(on: boolean) { this.setBool("indeterminate", on); }
  /** What is submitted when the box is checked (not the state; use `checked` for that). */
  override get value(): string { return this.str("value", "on"); }
  override set value(value: string) { this.setStr("value", value); }
  toggle(): void { this.#input.click(); }

  override control(): HTMLInputElement | null { return this.rendered ? this.#input : null; }
  get #input(): HTMLInputElement { return this.$<HTMLInputElement>("input"); }

  override ready(): void {
    const input = this.#input;
    this.bindControl(input);
    input.checked = this.#pending ?? this.bool("checked");
    // clicking changes the state, so the indeterminate look is over (as with a native checkbox)
    input.addEventListener("change", () => { if (this.indeterminate) this.indeterminate = false; });
  }

  override paint(): void {
    const input = this.#input;
    if (!this.dirty) input.checked = this.bool("checked");
    input.indeterminate = this.indeterminate;
  }

  override formValue(): FormValue { return this.checked ? this.value : null; }
  override resetValue(): void { this.#input.checked = this.bool("checked"); }
  override restoreValue(state: FormValue): void { this.#input.checked = state !== null; }
}

DlCheckbox.define();
