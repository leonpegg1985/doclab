import { DlElement } from "../element";
import html from "./dialog.html?raw";
import css from "./dialog.css?raw";

/**
 * <dl-dialog heading="Delete page?" open> … <dl-button slot="actions">Cancel</dl-button> </dl-dialog>
 * A modal dialog. Setting the open attribute (or calling show()) opens it; Escape, a click on the backdrop and close() close it.
 * Slots: default (the content), "title" (replaces the heading attribute) and "actions". Parts: dialog, title, body, footer.
 * Events: dl-close, with detail { returnValue }.
 */
export class DlDialog extends DlElement {
  static override tag = "dl-dialog";
  static override html = html;
  static override css = css;
  static override observed = ["open", "heading"] as const;

  returnValue = "";

  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }

  show(): void { this.open = true; }
  close(returnValue = ""): void {
    this.returnValue = returnValue;
    this.open = false;
  }

  override ready(): void {
    const dialog = this.$<HTMLDialogElement>("dialog");
    this.root.addEventListener("slotchange", () => this.update());
    dialog.addEventListener("click", event => { if (event.target === dialog) this.close("backdrop"); });
    dialog.addEventListener("close", () => {
      this.open = false;                       // Escape and the backdrop close the native dialog first
      this.emit("dl-close", { returnValue: this.returnValue });
      this.returnValue = "";
    });
  }

  override update(): void {
    const dialog = this.$<HTMLDialogElement>("dialog");
    this.$(".heading").textContent = this.heading;
    this.$(".head").hidden = !this.heading && !this.querySelector(':scope > [slot="title"]');
    this.$(".foot").hidden = !this.querySelector(':scope > [slot="actions"]');
    if (this.open && !dialog.open && this.isConnected) dialog.showModal();
    else if (!this.open && dialog.open) dialog.close();
  }
}

DlDialog.define();
