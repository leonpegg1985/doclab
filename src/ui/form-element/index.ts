import { DlElement } from "../element";
import html from "./form-element.html?raw";
import css from "./form-element.css?raw";

/** The native control inside a component's shadow DOM that holds its state. */
export type ControlElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** What a form control can submit. */
export type FormValue = string | File | FormData | null;

/**
 * The base of every form control (dl-input, dl-textarea, dl-select, dl-checkbox, dl-switch, dl-slider, dl-file-button).
 *
 * It makes the element a real form control: it is submitted with its form (FormData), takes part in validation (required, minlength,
 * pattern ... are checked by the native control inside and reported through the element), follows fieldset disabled and form reset,
 * and has `name`, `form`, `labels`, `validity`, `checkValidity()` and `reportValidity()` like a native control.
 * A <label for> that points at the element works, and its text becomes the accessible name of the native control inside.
 *
 * A subclass sets its template as usual and then:
 *   - returns its native control from control() (and calls bindControl(control) in ready())
 *   - copies its attributes into the shadow DOM in paint()
 *   - says what it submits in formValue(), and how to go back to its default in resetValue()
 * update() (run after every observed attribute change) then does paint(), syncControl() and commit() in that order.
 * Native "input" events already cross the shadow DOM; "change" does not, so bindControl() sends one from the element.
 */
export class DlFormElement extends DlElement {
  static override tag = "dl-form-element";
  static override html = html;
  static override css = css;
  static override observed: readonly string[] = ["name", "disabled", "required", "label", "invalid"];
  static override delegatesFocus = true;
  static formAssociated = true;

  readonly internals: ElementInternals;
  #formDisabled = false;
  #dirty = false;

  constructor() {
    super();
    this.internals = this.attachInternals();
  }

  /* attributes as properties */
  get name(): string { return this.str("name"); }
  set name(value: string) { this.setStr("name", value); }
  /** The disabled attribute, or a disabled fieldset around the element. */
  get disabled(): boolean { return this.bool("disabled") || this.#formDisabled; }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get required(): boolean { return this.bool("required"); }
  set required(on: boolean) { this.setBool("required", on); }
  /** Shows the control in its error state (a dl-field sets it). */
  get invalid(): boolean { return this.bool("invalid"); }
  set invalid(on: boolean) { this.setBool("invalid", on); }
  /** The accessible name given with the label attribute. */
  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  get type(): string { return this.localName; }

  /** The current value. Subclasses override this. */
  get value(): string { return ""; }
  set value(_value: string) {}
  /** True once the user (or code setting value) has changed the value, so a later change of the value attribute no longer applies. */
  get dirty(): boolean { return this.#dirty; }
  markDirty(): void { this.#dirty = true; }

  /* the form control API */
  get form(): HTMLFormElement | null { return this.internals.form; }
  get labels(): NodeListOf<HTMLLabelElement> { return this.internals.labels as NodeListOf<HTMLLabelElement>; }
  get validity(): ValidityState { return this.internals.validity; }
  get validationMessage(): string { return this.internals.validationMessage; }
  get willValidate(): boolean { return this.internals.willValidate; }
  checkValidity(): boolean { return this.internals.checkValidity(); }
  reportValidity(): boolean { return this.internals.reportValidity(); }
  setCustomValidity(message: string): void {
    this.control()?.setCustomValidity(message);
    this.syncValidity();
  }

  /* what a subclass provides */
  /** The native control inside the shadow DOM, or null before it exists. */
  control(): ControlElement | null { return null; }
  /** What the form submits for this element (null: nothing). */
  formValue(): FormValue { return this.value; }
  /** Back to the default value (a form reset). */
  resetValue(): void {}
  /** Takes back a value the browser saved (autofill, going back to the page). */
  restoreValue(state: FormValue): void { if (typeof state === "string") this.value = state; }
  /** Copies attributes into the shadow DOM. */
  paint(): void {}

  override update(): void {
    this.paint();
    this.syncControl();
    this.commit();
  }

  /** Listens to the native control: records edits, updates the form value and sends "change" from the element. */
  bindControl(control: ControlElement): void {
    control.addEventListener("input", () => { this.#dirty = true; this.commit(); });
    control.addEventListener("change", () => { this.#dirty = true; this.commit(); this.relayChange(); });
  }
  /** Native change events stay inside the shadow DOM, so the element sends its own. */
  relayChange(): void { this.dispatchEvent(new Event("change", { bubbles: true })); }

  /** disabled, required and the accessible name of the native control. */
  syncControl(): void {
    const control = this.control();
    if (!control) return;
    control.disabled = this.disabled;
    control.required = this.required;
    const name = this.accessibleName();
    if (name) control.setAttribute("aria-label", name); else control.removeAttribute("aria-label");
    control.setAttribute("aria-invalid", String(this.invalid));
  }

  /** The label attribute, aria-label, or the text of the <label> elements that point at this element. */
  accessibleName(): string {
    const own = this.str("label") || this.str("aria-label");
    if (own) return own;
    return [...this.labels].map(l => (l.textContent ?? "").trim()).filter(Boolean).join(" ");
  }

  /** Gives the form the current value and validity. */
  commit(): void {
    this.internals.setFormValue(this.disabled ? null : this.formValue());
    this.syncValidity();
  }
  /** Shows the native control's validity (required, pattern ...) as the element's own. */
  syncValidity(): void {
    const control = this.control();
    if (!control || control.validity.valid) this.internals.setValidity({});
    else this.internals.setValidity(control.validity, control.validationMessage, control);
  }

  /* called by the browser */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    if (this.rendered) this.update();
  }
  formResetCallback(): void {
    this.#dirty = false;
    if (!this.rendered) return;
    this.resetValue();
    this.update();
  }
  formStateRestoreCallback(state: FormValue): void {
    if (!this.rendered) return;
    this.restoreValue(state);
    this.update();
  }
}

DlFormElement.define();
