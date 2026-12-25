import { DlElement } from "../element";
import html from "./card.html?raw";
import css from "./card.css?raw";

/**
 * <dl-card heading="Qwen 3 4B" description="2.5 GB" selected interactive>
 *   <dl-tag slot="tags" variant="ok">loaded</dl-tag>
 *   <dl-icon-button slot="actions" icon="trash" label="Delete"></dl-icon-button>
 *   Runs on WebGPU.
 *   <dl-button slot="footer">Load</dl-button>
 * </dl-card>
 * A box that groups the information and actions of one thing (a model, an extension, a chat). Parts of the card that have no content are not shown.
 * Attributes: heading, description (or the "title" and "subtitle" slots), selected (accent border; reported as aria-current), interactive (the whole card is a button:
 * focusable, Enter and Space click it), busy, disabled, compact.
 * Slots: default (the body), "icon", "title", "subtitle", "tags", "actions", "footer". Parts: card, head, icon, title, description, actions, tags, body, footer.
 */
export class DlCard extends DlElement {
  static override tag = "dl-card";
  static override html = html;
  static override css = css;
  static override observed = ["heading", "description", "selected", "interactive", "disabled"] as const;

  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get description(): string { return this.str("description"); }
  set description(value: string) { this.setStr("description", value); }
  get selected(): boolean { return this.bool("selected"); }
  set selected(on: boolean) { this.setBool("selected", on); }
  get interactive(): boolean { return this.bool("interactive"); }
  set interactive(on: boolean) { this.setBool("interactive", on); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }

  override ready(): void {
    this.root.addEventListener("slotchange", () => this.update());
    this.addEventListener("keydown", event => {
      if (!this.interactive || event.target !== this || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      this.click();
    });
  }

  override update(): void {
    this.$(".heading").textContent = this.heading;
    this.$(".description").textContent = this.description;
    const has = (slot: string) => !!this.querySelector(`:scope > [slot="${slot}"]`);
    const icon = has("icon"), title = has("title") || this.heading !== "", sub = has("subtitle") || this.description !== "", actions = has("actions");
    this.$(".icon").hidden = !icon;
    this.$(".title").hidden = !title;
    this.$(".sub").hidden = !sub;
    this.$(".actions").hidden = !actions;
    this.$(".head").hidden = !(icon || title || sub || actions);
    this.$(".tags").hidden = !has("tags");
    this.$(".foot").hidden = !has("footer");
    this.$(".body").hidden = ![...this.childNodes].some(n => (n.nodeType === 1 && !(n as Element).hasAttribute("slot")) || (n.nodeType === 3 && (n.textContent ?? "").trim() !== ""));
    if (this.interactive && !this.disabled) { this.setAttribute("role", "button"); this.tabIndex = 0; }
    else { if (this.getAttribute("role") === "button") this.removeAttribute("role"); this.removeAttribute("tabindex"); }
    this.setAttribute("aria-disabled", String(this.disabled));
    if (this.selected) this.setAttribute("aria-current", "true"); else this.removeAttribute("aria-current");
  }
}

DlCard.define();
