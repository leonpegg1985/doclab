import { DlElement } from "../element";
import "../icon";
import html from "./empty-state.html?raw";
import css from "./empty-state.css?raw";

/**
 * <dl-empty-state icon="folder" heading="No documents yet" description="Create one or import files.">
 *   <dl-button slot="actions" variant="primary">New document</dl-button>
 * </dl-empty-state>
 * What a list or panel shows when it has nothing in it. Attributes: icon (a dl-icon name), heading, description, compact (less space, for small panels).
 * Slots: "icon" (replaces the icon), default (extra content under the text), "actions" (buttons). Parts: box, icon, glyph, heading, description, actions.
 */
export class DlEmptyState extends DlElement {
  static override tag = "dl-empty-state";
  static override html = html;
  static override css = css;
  static override observed = ["icon", "heading", "description"] as const;

  get icon(): string { return this.str("icon"); }
  set icon(value: string) { this.setStr("icon", value); }
  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get description(): string { return this.str("description"); }
  set description(value: string) { this.setStr("description", value); }

  override ready(): void { this.root.addEventListener("slotchange", () => this.update()); }

  override update(): void {
    const has = (slot: string) => !!this.querySelector(`:scope > [slot="${slot}"]`);
    this.$(".heading").textContent = this.heading;
    this.$(".desc").textContent = this.description;
    const glyph = this.$("dl-icon");
    if (this.icon) glyph.setAttribute("name", this.icon); else glyph.removeAttribute("name");
    this.$(".icon").hidden = !has("icon") && !this.icon;
    this.$(".extra").hidden = ![...this.childNodes].some(n => (n.nodeType === 1 && !(n as Element).hasAttribute("slot")) || (n.nodeType === 3 && (n.textContent ?? "").trim() !== ""));
    this.$(".actions").hidden = !has("actions");
  }
}

DlEmptyState.define();
