import { DlElement } from "../element";
import html from "./tree-item.html?raw";
import css from "./tree-item.css?raw";

/**
 * <dl-tree-item label="Guides" value="guides" expanded> <dl-tree-item label="Intro" value="intro"></dl-tree-item> </dl-tree-item>
 * One entry of a <dl-tree>. Nest items inside an item to make it a branch. The tree handles clicks and keys; the item only shows its state.
 * Attributes: label (or the "label" slot), value (defaults to the label), expanded, selected, disabled, leaf (never shows an expander, even with children),
 * lazy (shows an expander although the children are not in the page yet: listen for dl-toggle and add them when it opens),
 * toggle-only (clicking the row or pressing Enter opens or closes it instead of selecting it), no-drag (it cannot be dragged or moved with the keys in a reorderable tree).
 * Slots: default (child items), "label", "icon", "count" (a number or text on the right), "actions" (buttons shown on hover and focus).
 * Parts: row, chevron, icon, label, count, actions, children. Events: dl-toggle, with detail { expanded }, when it opens or closes.
 * CSS custom properties: --dl-tree-indent (how far each level moves in, default 16px).
 */
export class DlTreeItem extends DlElement {
  static override tag = "dl-tree-item";
  static override html = html;
  static override css = css;
  static override observed = ["label", "expanded", "selected", "disabled", "leaf", "lazy"] as const;

  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  get value(): string { return this.getAttribute("value") ?? this.label; }
  set value(value: string) { this.setStr("value", value); }
  get expanded(): boolean { return this.bool("expanded"); }
  set expanded(on: boolean) { this.setBool("expanded", on); }
  get selected(): boolean { return this.bool("selected"); }
  set selected(on: boolean) { this.setBool("selected", on); }
  get disabled(): boolean { return this.bool("disabled"); }
  set disabled(on: boolean) { this.setBool("disabled", on); }

  /** The items directly inside this one. */
  get items(): DlTreeItem[] { return [...this.children].filter((el): el is DlTreeItem => el.localName === "dl-tree-item"); }
  /** True when it has child items, or is marked lazy (and is not marked leaf). */
  get branch(): boolean { return !this.bool("leaf") && (this.items.length > 0 || this.bool("lazy")); }
  get parentItem(): DlTreeItem | null {
    const parent = this.parentElement;
    return parent?.localName === "dl-tree-item" ? (parent as DlTreeItem) : null;
  }
  /** How many items it is nested in (0 for the top level). */
  get level(): number {
    let n = 0;
    for (let p = this.parentItem; p; p = p.parentItem) n++;
    return n;
  }

  override ready(): void {
    this.setAttribute("role", "treeitem");
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    this.root.addEventListener("slotchange", () => this.update());
  }

  override update(): void {
    const branch = this.branch;
    this.$(".text").textContent = this.label;
    this.$(".icon").hidden = !this.querySelector(':scope > [slot="icon"]');
    this.toggleAttribute("data-branch", branch);
    this.style.setProperty("--dl-level", String(this.level));
    this.setAttribute("aria-level", String(this.level + 1));
    this.setAttribute("aria-selected", String(this.selected));
    this.setAttribute("aria-disabled", String(this.disabled));
    if (branch) this.setAttribute("aria-expanded", String(this.expanded)); else this.removeAttribute("aria-expanded");
  }

  override attributeChanged(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChanged(name, oldValue, newValue);
    if (name === "expanded") this.emit("dl-toggle", { expanded: this.expanded });
  }
}

DlTreeItem.define();
