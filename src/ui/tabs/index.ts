import { DlElement } from "../element";
import type { DlTab } from "../tab";
import html from "./tabs.html?raw";
import css from "./tabs.css?raw";

let counter = 0;

/**
 * <dl-tabs selected="models">
 *   <dl-tab name="models" label="Models">…</dl-tab>
 *   <dl-tab name="storage" label="Storage">…</dl-tab>
 * </dl-tabs>
 * The default slot takes <dl-tab> panels. Attributes: selected (the name of the open tab; the first enabled tab when missing or not found).
 * Keys: Arrow Left/Right, Home and End move between tabs. Events: dl-change, with detail { name }. Parts: tabs, list, panels.
 */
export class DlTabs extends DlElement {
  static override tag = "dl-tabs";
  static override html = html;
  static override css = css;
  static override observed = ["selected"] as const;

  #current = "";

  get selected(): string { return this.#current; }
  set selected(name: string) { this.setStr("selected", name); }

  /** The <dl-tab> children, in order. */
  get tabs(): DlTab[] { return [...this.children].filter((el): el is DlTab => el.localName === "dl-tab"); }

  override ready(): void {
    this.root.addEventListener("slotchange", () => this.update());
    this.addEventListener("dl-tab-change", () => this.update());
    const list = this.$(".list");
    list.addEventListener("click", event => {
      const button = (event.target as Element).closest<HTMLButtonElement>("button.tab");
      if (button) this.#choose(button.dataset.name ?? "", false);
    });
    list.addEventListener("keydown", event => this.#onKey(event));
  }

  override update(): void {
    const tabs = this.tabs, names = tabs.map((tab, i) => tab.getAttribute("name") || String(i));
    const wanted = this.str("selected");
    const usable = (i: number) => i >= 0 && !tabs[i]!.disabled;
    let at = names.indexOf(wanted);
    if (!usable(at)) at = tabs.findIndex((_, i) => usable(i));
    const before = this.#current;
    this.#current = at >= 0 ? names[at]! : "";

    const list = this.$(".list");
    list.replaceChildren(...tabs.map((tab, i) => {
      tab.id ||= `dl-tab-${++counter}`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tab";
      button.part.add("tab");
      button.id = `${tab.id}-button`;
      button.dataset.name = names[i]!;
      button.textContent = tab.label || names[i]!;
      button.disabled = tab.disabled;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-controls", tab.id);
      button.setAttribute("aria-selected", String(i === at));
      button.tabIndex = i === at ? 0 : -1;
      tab.setAttribute("aria-labelledby", button.id);
      tab.toggleAttribute("selected", i === at);
      return button;
    }));
    if (before !== this.#current && before !== "") this.emit("dl-change", { name: this.#current });
  }

  #choose(name: string, focus: boolean): void {
    this.setAttribute("selected", name);
    if (focus) this.$<HTMLButtonElement>(`button.tab[data-name="${CSS.escape(name)}"]`).focus();
  }

  #onKey(event: KeyboardEvent): void {
    const buttons = this.$$<HTMLButtonElement>("button.tab").filter(b => !b.disabled);
    const at = buttons.findIndex(b => b.dataset.name === this.#current);
    const go = (i: number) => { event.preventDefault(); this.#choose(buttons[(i + buttons.length) % buttons.length]!.dataset.name ?? "", true); };
    if (!buttons.length) return;
    if (event.key === "ArrowRight") go(at + 1);
    else if (event.key === "ArrowLeft") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(buttons.length - 1);
  }
}

DlTabs.define();
