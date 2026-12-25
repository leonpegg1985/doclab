import { DlElement } from "../element";
import html from "./section.html?raw";
import css from "./section.css?raw";

/**
 * <dl-section heading="Models" open> … </dl-section>
 * A collapsible section. Its title sticks to the top of the scrolling area while the section is on screen and scrolls away with the section's end.
 * Attributes: heading (or put the title in the "title" slot), open. Parts: details, summary, title, chevron, body. Events: dl-toggle, with detail { open }.
 * CSS custom properties: --dl-sticky-top (how far from the top the title sticks, so it can sit under a fixed header; dl-sidebar sets it),
 * --dl-section-gutter (the container's side padding, so the title's background spans the full width), --dl-section-bg.
 */
export class DlSection extends DlElement {
  static override tag = "dl-section";
  static override html = html;
  static override css = css;
  static override observed = ["heading", "open"] as const;

  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  toggle(force?: boolean): void { this.open = force ?? !this.open; }

  #last = false;          // the state listeners were last told about

  override ready(): void {
    const details = this.$<HTMLDetailsElement>("details");
    this.#last = this.open;
    details.addEventListener("toggle", () => {      // also fires after open is changed in code, so every change is reported once
      const open = details.open;
      if (open === this.#last) return;
      this.#last = open;
      if (this.open !== open) this.open = open;
      this.emit("dl-toggle", { open });
    });
  }

  override update(): void {
    this.$(".heading").textContent = this.heading;
    const details = this.$<HTMLDetailsElement>("details");
    if (details.open !== this.open) details.open = this.open;
  }
}

DlSection.define();
