import { navigate } from "../element/keys";
import { DlFormElement } from "../form-element";
import type { FormValue } from "../form-element";
import type { DlSegment } from "../segment";
import html from "./segmented.html?raw";
import css from "./segmented.css?raw";

/**
 * <dl-segmented name="view" value="chat" label="View">
 *   <dl-segment value="docs">Docs</dl-segment>
 *   <dl-segment value="chat" badge="2">Chat</dl-segment>
 * </dl-segmented>
 * A row of exclusive choices, for switching views or modes. It is a radio group: Arrow keys, Home and End move the choice, Tab enters and leaves.
 * Attributes: value (the chosen segment; the first enabled one when missing), name, label (accessible name), disabled, block (fill the width).
 * It is a form control (submits its value), like the other form components. Parts: group. Events: input and change when the user chooses.
 */
export class DlSegmented extends DlFormElement {
  static override tag = "dl-segmented";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "value"] as const;

  #value: string | null = null;        // set in code or by the user; null follows the value attribute

  /** The <dl-segment> children, in order. */
  get segments(): DlSegment[] { return [...this.children].filter((el): el is DlSegment => el.localName === "dl-segment"); }
  override get value(): string { return this.#current()?.value ?? ""; }
  override set value(value: string) {
    this.markDirty();
    this.#value = String(value);
    this.update();
  }

  override ready(): void {
    this.internals.role = "radiogroup";
    this.root.addEventListener("slotchange", () => this.update());
    this.addEventListener("click", event => {
      const segment = (event.target as Element).closest("dl-segment") as DlSegment | null;
      if (segment && segment.parentElement === this) this.#choose(segment, false);
    });
    this.addEventListener("keydown", event => this.#onKey(event));
  }

  override paint(): void {
    const current = this.#current();
    this.segments.forEach(segment => {
      const on = segment === current;
      segment.toggleAttribute("selected", on);
      segment.setAttribute("role", "radio");
      segment.setAttribute("aria-checked", String(on));
      segment.tabIndex = on && !this.disabled ? 0 : -1;
    });
    if (this.label) this.setAttribute("aria-label", this.label);
  }

  override formValue(): FormValue { return this.value; }
  override resetValue(): void { this.#value = null; }
  override restoreValue(state: FormValue): void { if (typeof state === "string") this.#value = state; }

  /** The chosen segment: the value set in code or by the user, else the value attribute, else the first enabled one. */
  #current(): DlSegment | undefined {
    const usable = this.segments.filter(s => !s.disabled), want = this.dirty && this.#value !== null ? this.#value : this.str("value");
    return usable.find(s => s.value === want) ?? usable[0];
  }

  #choose(segment: DlSegment, focus: boolean): void {
    if (this.disabled || segment.disabled) return;
    const changed = segment !== this.#current();
    this.markDirty();
    this.#value = segment.value;
    this.update();
    if (focus) segment.focus();
    if (changed) {
      this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      this.relayChange();
    }
  }

  #onKey(event: KeyboardEvent): void {
    const all = this.segments, current = this.#current();
    if ((event.key === "Enter" || event.key === " ") && (event.target as Element).localName === "dl-segment") { event.preventDefault(); this.#choose(event.target as DlSegment, true); return; }
    const next = navigate({ key: event.key, current: current ? all.indexOf(current) : -1, count: all.length, orientation: "both", isDisabled: i => all[i]!.disabled });
    if (next === null) return;
    event.preventDefault();
    if (all[next]) this.#choose(all[next]!, true);
  }
}

DlSegmented.define();
