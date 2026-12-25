import { DlFormElement } from "../form-element";
import html from "./select.html?raw";
import css from "./select.css?raw";

/**
 * <dl-select name="device" value="auto">
 *   <option value="auto">Auto</option>
 *   <optgroup label="More"><option value="wasm">WASM</option></optgroup>
 * </dl-select>
 * A drop-down list. Its choices are ordinary <option> and <optgroup> children, which the element copies into the native <select> in its shadow DOM
 * and keeps in step when they change. Attributes: value (the starting choice; an option with the selected attribute works too), name, label, disabled,
 * required, invalid. Parts: box, select, caret. Events: input, change.
 */
export class DlSelect extends DlFormElement {
  static override tag = "dl-select";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "value"] as const;

  #pending: string | null = null;      // a value set before its option exists
  #watcher = new MutationObserver(() => this.#sync());

  override get value(): string { return this.rendered ? this.#select.value : this.#pending ?? this.str("value"); }
  override set value(value: string) {
    this.markDirty();
    this.#pending = String(value);
    if (this.rendered) this.#apply();
  }
  get selectedIndex(): number { return this.#select.selectedIndex; }
  set selectedIndex(index: number) { this.markDirty(); this.#select.selectedIndex = index; this.update(); }
  get options(): HTMLOptionsCollection { return this.#select.options; }

  override control(): HTMLSelectElement | null { return this.rendered ? this.#select : null; }
  get #select(): HTMLSelectElement { return this.$<HTMLSelectElement>("select"); }

  override ready(): void {
    this.bindControl(this.#select);
    this.root.addEventListener("slotchange", () => this.#sync());
    this.#sync();
  }
  override connected(): void { this.#watcher.observe(this, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["value", "selected", "disabled", "label", "hidden"] }); this.#sync(); }
  override disconnected(): void { this.#watcher.disconnect(); }

  override paint(): void {
    if (!this.dirty && this.#pending === null) this.#choose(this.str("value"));
  }
  override resetValue(): void { this.#pending = null; this.#choose(this.str("value")); }

  /** Copies the <option> and <optgroup> children into the native select, keeping the current choice when it still exists. */
  #sync(): void {
    if (!this.rendered) return;
    const select = this.#select, keep = this.dirty || this.#pending !== null ? this.#pending ?? select.value : null;
    select.replaceChildren(...[...this.children].filter(el => el.localName === "option" || el.localName === "optgroup").map(el => el.cloneNode(true)));
    if (keep !== null && [...select.options].some(o => o.value === keep)) { select.value = keep; this.#pending = null; }
    else if (keep === null) this.#choose(this.str("value"));
    this.commit();
  }
  /** a value that has an option is chosen now; one that has none yet waits for its option */
  #apply(): void {
    const wanted = this.#pending;
    if (wanted !== null && [...this.#select.options].some(o => o.value === wanted)) { this.#select.value = wanted; this.#pending = null; }
    this.update();
  }
  #choose(value: string): void {
    const select = this.#select;
    if (value !== "" && [...select.options].some(o => o.value === value)) select.value = value;
  }
}

DlSelect.define();
