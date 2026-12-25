import { DlElement } from "../element";
import "../icon-button";
import html from "./panel.html?raw";
import css from "./panel.css?raw";

export type PanelSize = "sm" | "md" | "lg" | "xl";

/**
 * <dl-panel heading="Local models" size="lg"> … <dl-icon-button slot="actions" icon="refresh" label="Refresh"></dl-icon-button> … </dl-panel>
 * A large panel on top of the page, with a dimmed backdrop, for settings, lists and tools. It sits at the top of the window and scrolls inside: the header
 * (title, your buttons, a ✕ button), the "toolbar" area (a search box, a status line) and the footer stay in place while the body scrolls. It is modal: focus stays inside, the page
 * behind cannot be used, and closing returns focus to where it was. Panels can be opened on top of one another.
 * Attributes: open, heading (or the "title" slot), label (accessible name when there is no heading), size ("sm" 480px, "md" 600px default, "lg" 800px, "xl" 980px; never wider than the window),
 * fill (always as tall as the window, for panels that lay out their own content), persistent (Escape and a click on the backdrop do not close it; the ✕ button still does),
 * closable ("false" hides the ✕ button).
 * Slots: default (the body), "title", "actions" (buttons in the header, before the ✕), "toolbar" (fixed area under the header), "footer" (buttons at the bottom).
 * Methods: show(), close(returnValue), toggle(). Events: dl-open, dl-before-close (cancelable, with detail { reason: "close" | "escape" | "backdrop" }; close() in code does not ask),
 * dl-close with detail { returnValue }. Parts: dialog, frame, head, title, close, toolbar, body, footer.
 */
export class DlPanel extends DlElement {
  static override tag = "dl-panel";
  static override html = html;
  static override css = css;
  static override observed = ["open", "heading", "label", "closable"] as const;

  returnValue = "";

  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  get size(): PanelSize { const s = this.str("size", "md"); return s === "sm" || s === "lg" || s === "xl" ? s : "md"; }
  set size(value: PanelSize) { this.setStr("size", value); }
  get persistent(): boolean { return this.bool("persistent"); }
  set persistent(on: boolean) { this.setBool("persistent", on); }
  get closable(): boolean { return this.getAttribute("closable") !== "false"; }

  show(): void { this.open = true; }
  toggle(force?: boolean): void { this.open = force ?? !this.open; }
  /** Closes the panel (without asking dl-before-close). */
  close(returnValue = ""): void {
    this.returnValue = returnValue;
    this.open = false;
  }

  override ready(): void {
    const dialog = this.$<HTMLDialogElement>("dialog");
    this.root.addEventListener("slotchange", () => this.update());
    dialog.addEventListener("click", event => { if (event.target === dialog && !this.persistent) this.#ask("backdrop"); });
    this.$("dl-icon-button").addEventListener("click", () => this.#ask("close"));
    dialog.addEventListener("cancel", event => {            // Escape: the panel decides, so dl-before-close can stop it
      event.preventDefault();
      if (!this.persistent) this.#ask("escape");
    });
    dialog.addEventListener("close", () => {
      this.open = false;
      this.emit("dl-close", { returnValue: this.returnValue });
      this.returnValue = "";
    });
  }

  override update(): void {
    const dialog = this.$<HTMLDialogElement>("dialog");
    const has = (slot: string) => !!this.querySelector(`:scope > [slot="${slot}"]`);
    const titled = this.heading !== "" || has("title");
    this.$(".heading").textContent = this.heading;
    if (titled) { dialog.setAttribute("aria-labelledby", "title"); dialog.removeAttribute("aria-label"); }
    else { dialog.removeAttribute("aria-labelledby"); if (this.label) dialog.setAttribute("aria-label", this.label); else dialog.removeAttribute("aria-label"); }
    this.$("dl-icon-button").hidden = !this.closable;
    this.$(".head").hidden = !(titled || has("actions") || this.closable);
    this.$(".toolbar").hidden = !has("toolbar");
    this.$(".foot").hidden = !has("footer");
    if (this.open && !dialog.open && this.isConnected) { dialog.showModal(); this.emit("dl-open"); }
    else if (!this.open && dialog.open) dialog.close();
  }

  #ask(reason: "close" | "escape" | "backdrop"): void {
    if (this.emit("dl-before-close", { reason }, { cancelable: true })) this.close(reason);
  }
}

DlPanel.define();
