import { DlElement } from "../element";
import html from "./field.html?raw";
import css from "./field.css?raw";

/** A control that can be validated: a native form control, or one of the form components. */
type Validatable = HTMLElement & { validity: ValidityState; required?: boolean; invalid?: boolean };
const isControl = (el: Element): el is Validatable => "validity" in el && "checkValidity" in el;

/**
 * <dl-field label="Email" help="We never share it" required>
 *   <dl-input type="email" name="email" required></dl-input>
 * </dl-field>
 * Puts a label, help text and an error message around the controls in its default slot. Attributes: label, help, error (a message that you set yourself),
 * required (adds a * to the label; it is also shown when a control inside is required), inline (label beside the control).
 *
 * It names its controls: a control without a label or aria-label gets this label as its accessible name.
 * It shows validation: when a control inside is invalid (for example after the form is submitted) the control's message appears under it and the control
 * gets the invalid attribute; the message goes away once the control is valid again. A message set with the error attribute wins.
 * Parts: field, label, control, help, error. Clicking the label focuses the control.
 */
export class DlField extends DlElement {
  static override tag = "dl-field";
  static override html = html;
  static override css = css;
  static override observed = ["label", "help", "error", "required"] as const;

  #auto = "";                    // the message of a control that failed validation

  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  get help(): string { return this.str("help"); }
  set help(value: string) { this.setStr("help", value); }
  get error(): string { return this.str("error"); }
  set error(value: string) { this.setStr("error", value); }

  /** The controls inside, in order. */
  get controls(): Validatable[] { return [...this.querySelectorAll("*")].filter(isControl); }

  override ready(): void {
    this.root.addEventListener("slotchange", () => this.update());
    this.$("label").addEventListener("click", () => (this.controls[0] as HTMLElement | undefined)?.focus());
    // "invalid" does not bubble, but it can be caught on the way down
    this.addEventListener("invalid", event => {
      const control = event.target as Element;
      if (!isControl(control)) return;
      this.#auto = (control as unknown as { validationMessage?: string }).validationMessage || "Please check this value.";
      this.update();
    }, true);
    const recheck = (event: Event) => {
      const control = event.target as Element;
      if (this.#auto && isControl(control) && control.validity.valid) { this.#auto = ""; this.update(); }
    };
    this.addEventListener("input", recheck);
    this.addEventListener("change", recheck);
  }

  override update(): void {
    const controls = this.controls, message = this.error || this.#auto;
    this.$(".text").textContent = this.label;
    this.$(".help").textContent = message ? "" : this.help;
    this.$(".error").textContent = message;
    this.$(".req").hidden = !(this.bool("required") || controls.some(c => c.required));
    for (const control of controls) {
      control.toggleAttribute("invalid", !!message);
      const auto = control.dataset["dlAutoLabel"] === "1";
      if (this.label && (auto || (!control.hasAttribute("label") && !control.hasAttribute("aria-label")))) {
        control.setAttribute("label", this.label);
        control.dataset["dlAutoLabel"] = "1";
      }
    }
  }
}

DlField.define();
