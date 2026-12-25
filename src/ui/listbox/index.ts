import { DlElement } from "../element";
import { navigate } from "../element/keys";
import html from "./listbox.html?raw";
import css from "./listbox.css?raw";

const CHUNK = 200;          // rows built at first, and each time the list is scrolled near its end

export interface ListboxItem {
  value: string;
  label: string;
  /** Small text on the right, such as a keyboard shortcut. */
  hint?: string;
  /** A second line under the label. */
  description?: string;
  /** More words that the filter should match. */
  keywords?: string;
  group?: string;
  disabled?: boolean;
}

/**
 * <dl-listbox filterable placeholder="Type a command…"></dl-listbox>   listbox.items = [{ value: "save", label: "Save page", hint: "Ctrl+S" }, …]
 * A list to choose from, with an optional search box that filters it as you type: for a command palette or a model picker. The choices are set with the `items` property.
 * Keys: Arrow Up and Down, Page Up and Down, Home and End move the highlight (skipping disabled items), Enter chooses it; in the search box Escape first clears the text.
 * The mouse highlights what it passes over and a click chooses. A filter matches when every word you typed is found in the label, description or keywords; matches are marked in the label.
 * Attributes: filterable (show the search box), placeholder, label (accessible name), empty-text (shown when nothing matches, default "No matches"),
 * selectable (the chosen item stays marked as selected; otherwise choosing only sends the event, as for commands), value (the selected item).
 * Long lists stay fast: only the first 200 rows are built, and more are added as you scroll or move the highlight down (options carry aria-setsize and aria-posinset, so assistive
 * technology still knows the real size).
 * Properties: items, value, query. Methods: focus(), clear(). Events: dl-select with { value, item }, dl-filter with { query }.
 * Parts: listbox, search, input, list, empty. CSS custom properties: --dl-listbox-max-height (default 50vh).
 */
export class DlListbox extends DlElement {
  static override tag = "dl-listbox";
  static override html = html;
  static override css = css;
  static override observed = ["filterable", "placeholder", "label", "empty-text", "value"] as const;
  static override delegatesFocus = true;

  #items: readonly ListboxItem[] = [];
  #shown: ListboxItem[] = [];
  #query = "";
  #active = -1;               // index into #shown
  #value: string | null = null;
  #limit = CHUNK;             // how many rows may exist
  #built = 0;                 // how many rows do exist
  #lastGroup: string | undefined;

  get items(): readonly ListboxItem[] { return this.#items; }
  set items(list: readonly ListboxItem[]) {
    this.#items = [...list];
    if (this.rendered) this.#render(true);
  }
  get value(): string { return this.#value ?? this.str("value"); }
  set value(value: string) { this.#value = value; if (this.rendered) this.#render(false); }
  get query(): string { return this.#query; }
  set query(text: string) { this.#query = text; if (this.rendered) { this.#input.value = text; this.#render(true); } }
  /** The item that has the highlight. */
  get activeItem(): ListboxItem | undefined { return this.#shown[this.#active]; }

  clear(): void { this.query = ""; }

  get #input(): HTMLInputElement { return this.$<HTMLInputElement>("input"); }
  get #list(): HTMLElement { return this.$(".list"); }

  override ready(): void {
    const input = this.#input, list = this.#list;
    input.addEventListener("input", () => { this.#query = input.value; this.#render(true); this.emit("dl-filter", { query: this.#query }); });
    input.addEventListener("keydown", event => this.#onKey(event, true));
    list.addEventListener("keydown", event => this.#onKey(event, false));
    list.addEventListener("mousedown", event => event.preventDefault());           // keep focus where it is
    list.addEventListener("scroll", () => {
      if (this.#built < this.#shown.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 240) { this.#limit += CHUNK; this.#build(Math.min(this.#shown.length, this.#limit)); }
    });
    list.addEventListener("pointermove", event => {
      const index = this.#indexOf(event.target);
      if (index >= 0 && index !== this.#active && !this.#shown[index]?.disabled) this.#setActive(index, false);
    });
    list.addEventListener("click", event => {
      const index = this.#indexOf(event.target);
      if (index >= 0) this.#choose(index);
    });
  }

  override update(): void {
    const filterable = this.bool("filterable"), input = this.#input, list = this.#list;
    this.$(".search").hidden = !filterable;
    input.placeholder = this.str("placeholder");
    const name = this.str("label");
    if (name) { input.setAttribute("aria-label", name); list.setAttribute("aria-label", name); } else { input.removeAttribute("aria-label"); list.removeAttribute("aria-label"); }
    list.tabIndex = filterable ? -1 : 0;
    this.#render(false);
  }

  #matches(item: ListboxItem): boolean {
    const words = this.#query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = `${item.label} ${item.description ?? ""} ${item.keywords ?? ""}`.toLowerCase();
    return words.every(w => hay.includes(w));
  }

  /** Rebuilds the visible list. `refilter` recomputes what matches (and moves the highlight to the first match when it was lost). */
  #render(refilter: boolean): void {
    const list = this.#list, previous = this.activeItem, scroll = list.scrollTop;
    if (refilter || !this.#shown.length) { this.#shown = this.#items.filter(item => this.#matches(item)); if (refilter) this.#limit = CHUNK; }
    this.#built = 0;
    this.#lastGroup = undefined;
    list.replaceChildren();
    this.#build(Math.min(this.#shown.length, this.#limit));
    list.scrollTop = scroll;
    const empty = this.$(".empty");
    empty.hidden = this.#shown.length > 0;
    empty.textContent = this.str("empty-text", "No matches");
    let next = previous ? this.#shown.indexOf(previous) : -1;
    if (next < 0 || this.#shown[next]?.disabled) next = this.#firstEnabled();
    this.#setActive(next, false);
  }

  /** Builds the rows up to (not including) index `upTo`. */
  #build(upTo: number): void {
    if (upTo <= this.#built) return;
    const words = this.#query.toLowerCase().split(/\s+/).filter(Boolean), value = this.value, selectable = this.bool("selectable"), total = this.#shown.length;
    const nodes: HTMLElement[] = [];
    for (let i = this.#built; i < upTo; i++) {
      const item = this.#shown[i]!;
      if (item.group && item.group !== this.#lastGroup) { const g = document.createElement("div"); g.className = "group"; g.setAttribute("role", "presentation"); g.textContent = item.group; nodes.push(g); }
      this.#lastGroup = item.group;
      const row = document.createElement("div");
      row.className = "opt"; row.id = `opt${i}`; row.dataset["index"] = String(i); row.setAttribute("role", "option");
      row.setAttribute("aria-setsize", String(total)); row.setAttribute("aria-posinset", String(i + 1));
      row.setAttribute("aria-selected", String(selectable && item.value === value));
      if (item.disabled) row.setAttribute("aria-disabled", "true");
      const text = document.createElement("span");
      text.className = "text";
      text.append(...highlight(item.label, words));
      if (item.description) { const d = document.createElement("span"); d.className = "desc"; d.textContent = item.description; text.append(d); }
      row.append(text);
      if (item.hint) { const h = document.createElement("span"); h.className = "hint"; h.textContent = item.hint; row.append(h); }
      nodes.push(row);
    }
    this.#list.append(...nodes);
    this.#built = upTo;
  }

  /** The first enabled item, or -1. */
  #firstEnabled(): number { return navigate({ key: "Home", current: -1, count: this.#shown.length, isDisabled: i => !!this.#shown[i]?.disabled }) ?? -1; }

  #setActive(index: number, scroll: boolean): void {
    if (index >= this.#built) { this.#limit = Math.max(this.#limit, index + 1); this.#build(index + 1); }
    this.#active = index;
    const list = this.#list, input = this.#input;
    for (const row of list.querySelectorAll<HTMLElement>(".opt")) row.classList.toggle("active", Number(row.dataset["index"]) === index);
    const id = index >= 0 ? `opt${index}` : "";
    for (const el of [input, list]) { if (id) el.setAttribute("aria-activedescendant", id); else el.removeAttribute("aria-activedescendant"); }
    if (scroll && id) this.$(`#${id}`).scrollIntoView({ block: "nearest" });
  }

  #indexOf(target: EventTarget | null): number {
    const row = target instanceof Element ? target.closest<HTMLElement>(".opt") : null;
    return row ? Number(row.dataset["index"]) : -1;
  }

  #choose(index: number): void {
    const item = this.#shown[index];
    if (!item || item.disabled) return;
    if (this.bool("selectable")) { this.#value = item.value; this.#render(false); }
    this.emit("dl-select", { value: item.value, item });
  }

  #onKey(event: KeyboardEvent, inInput: boolean): void {
    const next = navigate({ key: event.key, current: this.#active, count: this.#shown.length, page: 8, isDisabled: i => !!this.#shown[i]?.disabled });
    if (next !== null) { event.preventDefault(); this.#setActive(next, true); return; }
    if (event.key === "Enter") { if (!event.isComposing) { event.preventDefault(); this.#choose(this.#active); } }
    else if (event.key === "Escape" && inInput && this.#query !== "") { this.clear(); this.emit("dl-filter", { query: "" }); event.stopPropagation(); event.preventDefault(); }
  }
}

/** The label as text and <mark> pieces, with every typed word marked where it first occurs. */
function highlight(label: string, words: string[]): Node[] {
  const lower = label.toLowerCase(), spans: [number, number][] = [];
  for (const w of words) { const at = lower.indexOf(w); if (at >= 0) spans.push([at, at + w.length]); }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const s of spans) { const last = merged.at(-1); if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]]); }
  const out: Node[] = [];
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) out.push(document.createTextNode(label.slice(pos, a)));
    const m = document.createElement("mark"); m.textContent = label.slice(a, b); out.push(m);
    pos = b;
  }
  if (pos < label.length) out.push(document.createTextNode(label.slice(pos)));
  return out.length ? out : [document.createTextNode(label)];
}

DlListbox.define();
