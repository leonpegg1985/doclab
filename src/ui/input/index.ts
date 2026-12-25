import { DlFormElement } from "../form-element";
import html from "./input.html?raw";
import css from "./input.css?raw";

export type InputType = "text" | "search" | "email" | "url" | "tel" | "password" | "number" | "date" | "datetime-local" | "time";
const TYPES: readonly string[] = ["text", "search", "email", "url", "tel", "password", "number", "date", "datetime-local", "time"];
/** attributes that are passed to the native <input> as they are */
const PASS = ["placeholder", "autocomplete", "inputmode", "min", "max", "step", "minlength", "maxlength", "pattern", "spellcheck", "autocapitalize", "enterkeyhint"] as const;

/**
 * <dl-input name="title" type="search" placeholder="Search…" clearable required></dl-input>
 * A single-line text field. Attributes: type, value (the starting value), placeholder, name, label (accessible name), disabled, readonly, required,
 * minlength, maxlength, pattern, min, max, step, autocomplete, inputmode, clearable (a ✕ button while there is text), invalid.
 * Slots: "start" and "end" (icons or buttons). Parts: box, input, clear.
 * Events: input and change, like a native input; Enter submits the form the element is in.
 * Methods: focus(), select(). Property: suggestions (a list of strings offered as the user types, like a datalist; a datalist elsewhere in the page cannot be reached from inside the shadow DOM).
 */
export class DlInput extends DlFormElement {
  static override tag = "dl-input";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "type", "value", "readonly", "clearable", ...PASS] as const;

  #pending: string | null = null;      // a value set before the template existed
  #suggestions: readonly string[] = [];

  override get type(): InputType {
    const t = this.str("type", "text");
    return (TYPES.includes(t) ? t : "text") as InputType;
  }
  override set type(value: InputType) { this.setStr("type", value); }
  get placeholder(): string { return this.str("placeholder"); }
  set placeholder(value: string) { this.setStr("placeholder", value); }
  get readOnly(): boolean { return this.bool("readonly"); }
  set readOnly(on: boolean) { this.setBool("readonly", on); }
  get clearable(): boolean { return this.bool("clearable"); }
  set clearable(on: boolean) { this.setBool("clearable", on); }

  override get value(): string { return this.rendered ? this.#input.value : this.#pending ?? this.str("value"); }
  override set value(value: string) {
    this.markDirty();
    if (!this.rendered) { this.#pending = String(value); return; }
    this.#input.value = String(value);
    this.update();
  }
  get suggestions(): readonly string[] { return this.#suggestions; }
  set suggestions(list: readonly string[]) { this.#suggestions = [...list]; if (this.rendered) this.#paintSuggestions(); }
  get valueAsNumber(): number { return this.#input.valueAsNumber; }
  select(): void { this.#input.select(); }

  override control(): HTMLInputElement | null { return this.rendered ? this.#input : null; }
  get #input(): HTMLInputElement { return this.$<HTMLInputElement>("input"); }

  override ready(): void {
    const input = this.#input;
    this.bindControl(input);
    input.value = this.#pending ?? this.str("value");
    input.addEventListener("input", () => this.#syncClear());
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented) this.form?.requestSubmit();
    });
    this.$("button").addEventListener("click", () => {
      const field = this.#input;
      field.value = "";
      this.markDirty();
      field.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      this.relayChange();
      field.focus();
    });
  }

  override paint(): void {
    const input = this.#input;
    input.type = this.type;
    for (const name of PASS) {
      const value = this.getAttribute(name);
      if (value === null) input.removeAttribute(name); else input.setAttribute(name, value);
    }
    input.readOnly = this.readOnly;
    if (!this.dirty) input.value = this.str("value");
    this.#paintSuggestions();
    this.#syncClear();
  }

  #paintSuggestions(): void {
    const list = this.$<HTMLDataListElement>("datalist"), input = this.#input;
    list.replaceChildren(...this.#suggestions.map(text => { const o = document.createElement("option"); o.value = text; return o; }));
    if (this.#suggestions.length) input.setAttribute("list", "suggestions"); else input.removeAttribute("list");
  }

  override resetValue(): void { this.#input.value = this.str("value"); }

  #syncClear(): void {
    this.$("button").hidden = !(this.clearable && this.#input.value !== "" && !this.disabled && !this.readOnly);
  }
}

DlInput.define();
