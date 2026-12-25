import { DlElement } from "../element";
import { dismissOn } from "../element/dismiss";
import "../button";
import "../icon-button";
import "../textarea";
import type { DlTextarea } from "../textarea";
import html from "./composer.html?raw";
import css from "./composer.css?raw";

const coarse = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : null;

/**
 * <dl-composer placeholder="Ask about your docs…"> <dl-checkbox slot="options">Use my docs</dl-checkbox> </dl-composer>
 * The message box of a chat: a text field that grows with its text, a Send button (a Stop button while `busy`), and an optional pop-up of options.
 * Enter sends and Shift+Enter adds a line; on touch screens Enter always adds a line. Empty text is never sent. After dl-send the box is cleared unless a listener cancels the event.
 * Attributes: placeholder, value (the starting text), disabled, busy (the field is locked and Stop replaces Send). Slots: "options" (the pop-up opens from an options button that
 * appears when there is content in the slot; it closes on Escape or a click elsewhere). Parts: composer, input, options, options-button, send, stop.
 * Events: dl-send with { value } (cancelable), dl-stop. Properties: value. Methods: focus(), clear(), openOptions(), closeOptions().
 * CSS custom properties: --dl-composer-max (widest the box gets, default 900px).
 */
export class DlComposer extends DlElement {
  static override tag = "dl-composer";
  static override html = html;
  static override css = css;
  static override observed = ["placeholder", "value", "disabled", "busy"] as const;
  static override delegatesFocus = true;

  get placeholder(): string { return this.str("placeholder"); }
  set placeholder(value: string) { this.setStr("placeholder", value); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }
  get busy(): boolean { return this.bool("busy"); }
  set busy(on: boolean) { this.setBool("busy", on); }
  get value(): string { return this.#field.value; }
  set value(text: string) { this.#field.value = text; }
  get optionsOpen(): boolean { return !this.$(".opts").hidden; }

  /** Puts the cursor in the text field (and not on the options button, which would be the last thing the keyboard visited). */
  override focus(options?: FocusOptions): void { this.#field.focus(options); }
  clear(): void { this.#field.value = ""; }
  openOptions(): void { this.#setOptions(true); }
  closeOptions(): void { this.#setOptions(false); }

  get #field(): DlTextarea { return this.$<DlTextarea>("dl-textarea"); }

  override ready(): void {
    this.#field.addEventListener("dl-submit", () => this.#send());
    this.$(".send").addEventListener("click", () => this.#send());
    this.$(".stop").addEventListener("click", () => this.emit("dl-stop"));
    this.$(".optsBtn").addEventListener("click", event => { event.stopPropagation(); this.#setOptions(!this.optionsOpen); });
    this.root.addEventListener("slotchange", () => this.update());
    coarse?.addEventListener("change", () => this.update(), { signal: this.signal });
  }
  override connected(): void {
    dismissOn(this, reason => { this.#setOptions(false); if (reason === "escape") this.$<HTMLElement>(".optsBtn").focus(); }, this.signal, { outside: "click", when: () => this.optionsOpen });
  }

  override update(): void {
    const field = this.#field, busy = this.busy;
    field.setAttribute("placeholder", this.placeholder);
    if (!field.dirty && this.hasAttribute("value")) field.setAttribute("value", this.str("value"));
    field.toggleAttribute("disabled", this.disabled || busy);
    if (coarse?.matches) field.removeAttribute("enter"); else field.setAttribute("enter", "submit");
    this.$(".send").hidden = busy;
    this.$(".stop").hidden = !busy;
    this.$(".send").toggleAttribute("disabled", this.disabled);
    const hasOptions = !!this.querySelector(':scope > [slot="options"]');
    this.$(".optsBtn").hidden = !hasOptions;
    if (!hasOptions) this.$(".opts").hidden = true;
    this.$(".optsBtn").setAttribute("aria-expanded", String(this.optionsOpen));
  }

  #setOptions(open: boolean): void {
    this.$(".opts").hidden = !open;
    this.$(".optsBtn").setAttribute("aria-expanded", String(open));
  }

  #send(): void {
    const text = this.#field.value;
    if (this.busy || this.disabled || text.trim() === "") return;
    if (this.emit("dl-send", { value: text }, { cancelable: true })) this.clear();
  }
}

DlComposer.define();
