import { DlElement } from "../element";
import { navigate } from "../element/keys";
import type { DlTreeItem } from "../tree-item";
import html from "./tree.html?raw";
import css from "./tree.css?raw";

/** Where an item is dropped relative to the item under it: above it, inside it (as its child) or below it. */
export type DropPosition = "before" | "inside" | "after";

/**
 * <dl-tree label="Documents" toggle-on-click>
 *   <dl-tree-item label="Guides" expanded> <dl-tree-item label="Intro" value="intro"></dl-tree-item> </dl-tree-item>
 * </dl-tree>
 * A tree of <dl-tree-item> elements for moving through nested content. One item at a time is selected (click, Enter or Space). Keys: Arrow Up and Down move between
 * the visible items, Arrow Right opens a branch (or goes to its first child), Arrow Left closes it (or goes to the parent), Home and End jump to the ends.
 * Only one item is in the tab order, so Tab goes through the tree in one stop.
 * Attributes: label (accessible name), toggle-on-click (clicking a branch's row opens or closes it as well as selecting it; otherwise use the arrow or double-click).
 * Methods: select(item), toggle(item), expandAll(), collapseAll(). Properties: items, value, selectedItem.
 * Events: dl-select, with detail { item, value }; items send dl-toggle. Clicks on buttons put in an item's "actions" slot do not select the item.
 * Reordering (add no-hover-open to stop closed branches opening while an item is dragged over them): with the reorderable attribute items can be dragged onto another item: the top quarter of its row drops before it, the bottom quarter after it, the middle inside it
 * (a closed branch opens after a moment). Keys: Alt+Arrow Up and Down move the focused item before the previous or after the next sibling, Alt+Arrow Left moves it out of its parent,
 * Alt+Arrow Right moves it into the sibling above. Either way the tree sends dl-move with { item, target, position: "before" | "inside" | "after" } first: call preventDefault() to
 * handle the move yourself (for example by changing your data and redrawing); otherwise the tree moves the element and then sends dl-moved with the same detail.
 */
export class DlTree extends DlElement {
  static override tag = "dl-tree";
  static override html = html;
  static override css = css;
  static override observed = ["label", "reorderable"] as const;

  #watcher = new MutationObserver(() => this.#roving());
  #drag: DlTreeItem | null = null;
  #over: DlTreeItem | null = null;
  #where: DropPosition | null = null;
  #leave = 0;
  #open = 0;

  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  /** Every item at every depth, in document order. */
  get items(): DlTreeItem[] { return [...this.querySelectorAll<DlTreeItem>("dl-tree-item")]; }
  /** The items that can be reached now: not hidden inside a closed branch. */
  get visibleItems(): DlTreeItem[] {
    return this.items.filter(item => { for (let p = item.parentItem; p; p = p.parentItem) if (!p.expanded) return false; return true; });
  }
  get selectedItem(): DlTreeItem | null { return this.items.find(item => item.selected) ?? null; }
  get value(): string { return this.selectedItem?.value ?? ""; }

  select(item: DlTreeItem, { focus = false } = {}): void {
    if (item.disabled) return;
    const changed = !item.selected;
    for (const other of this.items) other.selected = other === item;
    this.#roving(item);
    if (focus) item.focus();
    if (changed) this.emit("dl-select", { item, value: item.value });
  }
  toggle(item: DlTreeItem, force?: boolean): void {
    if (item.branch && !item.disabled) item.expanded = force ?? !item.expanded;
  }
  expandAll(): void { for (const item of this.items) if (item.branch) item.expanded = true; }
  collapseAll(): void { for (const item of this.items) if (item.branch) item.expanded = false; }

  override ready(): void {
    this.setAttribute("role", "tree");
    this.root.addEventListener("slotchange", () => this.#roving());
    this.addEventListener("click", event => this.#onClick(event));
    this.addEventListener("dblclick", event => {
      const item = this.#itemOf(event);
      if (item && !this.bool("toggle-on-click") && !item.hasAttribute("toggle-only") && !this.#fromActions(event)) this.toggle(item);
    });
    this.addEventListener("keydown", event => this.#onKey(event));
    this.addEventListener("dragstart", event => this.#onDragStart(event));
    this.addEventListener("dragover", event => this.#onDragOver(event));
    this.addEventListener("dragleave", () => { window.clearTimeout(this.#leave); this.#leave = window.setTimeout(() => this.#clearDrop(), 60); });
    this.addEventListener("drop", event => this.#onDrop(event));
    this.addEventListener("dragend", () => this.#endDrag());
  }
  override connected(): void {
    this.#watcher.observe(this, { subtree: true, childList: true, attributes: true, attributeFilter: ["expanded", "disabled", "selected", "no-drag"] });
    this.#roving();
  }
  override disconnected(): void { this.#watcher.disconnect(); }

  override update(): void {
    if (this.label) this.setAttribute("aria-label", this.label); else this.removeAttribute("aria-label");
    this.#roving();
  }

  #itemOf(event: Event): DlTreeItem | null {
    return (event.composedPath().find(n => n instanceof Element && n.localName === "dl-tree-item") as DlTreeItem | undefined) ?? null;
  }
  /** True when the click came from something the app put in an item's "actions" slot. */
  #fromActions(event: Event): boolean {
    return event.composedPath().some(n => n instanceof Element && n.getAttribute("slot") === "actions");
  }

  #onClick(event: MouseEvent): void {
    const item = this.#itemOf(event);
    if (!item || item.disabled || this.#fromActions(event)) return;
    if (event.composedPath().some(n => n instanceof Element && n.classList.contains("chev"))) { this.toggle(item); return; }
    if (item.hasAttribute("toggle-only")) { this.toggle(item); this.#roving(item); item.focus(); return; }
    this.select(item, { focus: true });
    if (this.bool("toggle-on-click")) this.toggle(item);
  }

  #onKey(event: KeyboardEvent): void {
    const item = event.target instanceof Element && event.target.localName === "dl-tree-item" ? (event.target as DlTreeItem) : null;
    if (!item) return;              // keys pressed in a button inside an item are that button's business
    if (event.altKey && this.bool("reorderable") && this.#keyMove(event, item)) return;
    const visible = this.visibleItems.filter(i => !i.disabled), at = visible.indexOf(item);
    const go = (target: DlTreeItem | undefined) => { event.preventDefault(); if (target) { this.#roving(target); target.focus(); } };
    const moved = navigate({ key: event.key, current: at, count: visible.length, wrap: false });
    if (moved !== null) { go(visible[moved]); return; }
    switch (event.key) {
      case "ArrowRight":
        if (item.branch && !item.expanded) { event.preventDefault(); this.toggle(item, true); }
        else if (item.branch) go(item.items.find(i => !i.disabled));
        break;
      case "ArrowLeft":
        if (item.branch && item.expanded) { event.preventDefault(); this.toggle(item, false); }
        else go(item.parentItem ?? undefined);
        break;
      case "Enter": case " ":
        event.preventDefault();
        if (item.hasAttribute("toggle-only")) { this.toggle(item); break; }
        this.select(item);
        if (this.bool("toggle-on-click")) this.toggle(item);
        break;
    }
  }

  /* ---- reordering ---- */
  #siblingOf(item: DlTreeItem, dir: "previousElementSibling" | "nextElementSibling"): DlTreeItem | null {
    for (let el = item[dir]; el; el = el[dir]) if (el.localName === "dl-tree-item") return el as DlTreeItem;
    return null;
  }

  /** Alt+arrows: move the item among its siblings, out of its parent, or into the sibling above. Returns true when the key was used. */
  #keyMove(event: KeyboardEvent, item: DlTreeItem): boolean {
    let target: DlTreeItem | null = null, position: DropPosition = "before";
    switch (event.key) {
      case "ArrowUp": target = this.#siblingOf(item, "previousElementSibling"); position = "before"; break;
      case "ArrowDown": target = this.#siblingOf(item, "nextElementSibling"); position = "after"; break;
      case "ArrowLeft": target = item.parentItem; position = "after"; break;
      case "ArrowRight": target = this.#siblingOf(item, "previousElementSibling"); position = "inside"; break;
      default: return false;
    }
    event.preventDefault();
    if (target && !item.disabled && !item.hasAttribute("no-drag")) { this.#move(item, target, position); item.focus(); }
    return true;
  }

  #move(item: DlTreeItem, target: DlTreeItem, position: DropPosition): boolean {
    const detail = { item, target, position };
    if (!this.emit("dl-move", detail, { cancelable: true })) return false;
    if (position === "before") target.before(item);
    else if (position === "after") target.after(item);
    else { target.append(item); target.expanded = true; }
    this.#roving();
    this.emit("dl-moved", detail);
    return true;
  }

  #zone(item: DlTreeItem, event: DragEvent): DropPosition {
    const row = item.root.querySelector(".row")!.getBoundingClientRect(), y = (event.clientY - row.top) / Math.max(1, row.height);
    return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
  }
  #clearDrop(): void {
    window.clearTimeout(this.#open);
    this.#over?.removeAttribute("data-drop");
    this.#over = null;
    this.#where = null;
  }
  #endDrag(): void {
    this.#clearDrop();
    this.#drag?.removeAttribute("dragging");
    this.#drag = null;
  }
  #onDragStart(event: DragEvent): void {
    if (!this.bool("reorderable")) return;
    const item = this.#itemOf(event);
    if (!item || item.disabled || item.hasAttribute("no-drag") || this.#fromActions(event)) { event.preventDefault(); return; }
    this.#drag = item;
    item.setAttribute("dragging", "");
    event.dataTransfer?.setData("text/plain", item.value);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  }
  #onDragOver(event: DragEvent): void {
    const drag = this.#drag;
    if (!drag) return;
    window.clearTimeout(this.#leave);
    const target = this.#itemOf(event);
    if (!target || target === drag || drag.contains(target) || target.disabled) { this.#clearDrop(); if (event.dataTransfer) event.dataTransfer.dropEffect = "none"; return; }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const where = this.#zone(target, event);
    if (target !== this.#over) { this.#clearDrop(); this.#over = target; }
    this.#where = where;
    target.setAttribute("data-drop", where);
    window.clearTimeout(this.#open);
    if (where === "inside" && target.branch && !target.expanded && !this.bool("no-hover-open")) this.#open = window.setTimeout(() => { target.expanded = true; }, 700);
  }
  #onDrop(event: DragEvent): void {
    const drag = this.#drag, over = this.#over, where = this.#where;
    if (!drag || !over || !where) return;
    event.preventDefault();
    this.#endDrag();
    this.#move(drag, over, where);
  }

  /** Keeps exactly one item in the tab order: the given one, else the selected one, else the first visible one. */
  #roving(focusable?: DlTreeItem): void {
    const visible = this.visibleItems.filter(i => !i.disabled);
    const keep = focusable ?? (visible.includes(this.selectedItem as DlTreeItem) ? this.selectedItem : null) ?? (visible.includes(this.#last as DlTreeItem) ? this.#last : null) ?? visible[0] ?? null;
    this.#last = keep;
    const reorder = this.bool("reorderable");
    for (const item of this.items) {
      item.tabIndex = item === keep ? 0 : -1;
      if (reorder && !item.disabled && !item.hasAttribute("no-drag")) item.setAttribute("draggable", "true"); else if (item.getAttribute("draggable") === "true") item.removeAttribute("draggable");
    }
  }
  #last: DlTreeItem | null = null;
}

DlTree.define();
