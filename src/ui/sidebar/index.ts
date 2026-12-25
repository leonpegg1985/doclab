import { DlElement } from "../element";
import { dismissOn } from "../element/dismiss";
import { rememberFocus, trapFocus } from "../element/focus";
import html from "./sidebar.html?raw";
import css from "./sidebar.css?raw";

/**
 * <dl-sidebar heading="Settings" side="end" breakpoint="1100" open>
 *   <dl-section heading="Models"> … </dl-section>
 *   <div slot="footer"> icon buttons </div>
 * </dl-sidebar>
 * A side panel. On a screen at least `breakpoint` pixels wide (default 1100) it is a column of the page layout; on a narrower one it is a drawer that slides in
 * over the page with a dimmed backdrop. The title and close button stay at the top, the footer stays at the bottom, and the <dl-section> titles inside
 * stick under the header while their section scrolls.
 * While the drawer is open, Tab and Shift+Tab stay inside it.
 * Attributes: heading (or the "title" slot), side ("start" or "end"; which edge the drawer slides from), open (drawer only), breakpoint.
 * Slots: default, "title", "actions" (buttons beside the close button), "footer". Parts: pane, head, title, close, content, footer, scrim.
 * Events: dl-toggle, with detail { open }, and dl-close when the user closes the drawer (close button, backdrop, Escape).
 * CSS custom properties: --dl-sidebar-width (column width), --dl-sidebar-head (header height), --dl-sidebar-pad (side padding).
 */
export class DlSidebar extends DlElement {
  static override tag = "dl-sidebar";
  static override html = html;
  static override css = css;
  static override observed = ["heading", "open", "side", "breakpoint"] as const;

  #query: MediaQueryList | null = null;
  #watch: AbortController | null = null;
  #wasOpen = false;
  #restore: (() => void) | null = null;
  #trap: AbortController | null = null;

  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get open(): boolean { return this.bool("open"); }
  set open(on: boolean) { this.setBool("open", on); }
  get side(): "start" | "end" { return this.str("side") === "end" ? "end" : "start"; }
  set side(value: "start" | "end") { this.setStr("side", value); }
  /** "column" when the screen is wide enough for a permanent column, otherwise "drawer". */
  get mode(): "column" | "drawer" { return this.getAttribute("data-mode") === "column" ? "column" : "drawer"; }

  show(): void { this.open = true; }
  close(): void { this.open = false; }
  toggle(force?: boolean): void { this.open = force ?? !this.open; }

  override ready(): void {
    this.root.addEventListener("slotchange", () => this.update());
    this.$(".close").addEventListener("click", () => this.#dismiss());
    this.$(".scrim").addEventListener("click", () => this.#dismiss());
  }

  override connected(): void {
    this.#watchScreen();
    dismissOn(this, () => this.#dismiss(), this.signal, { outside: false, when: () => this.open && this.mode === "drawer" });
  }
  override disconnected(): void { this.#watch?.abort(); this.#watch = null; this.#trap?.abort(); this.#trap = null; }

  override attributeChanged(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === "breakpoint") this.#watchScreen();
    super.attributeChanged(name, oldValue, newValue);
  }

  override update(): void {
    this.$(".heading").textContent = this.heading;
    this.$(".foot").hidden = !this.querySelector(':scope > [slot="footer"]');
    const drawer = this.mode === "drawer", showing = drawer && this.open;
    this.$(".scrim").hidden = !showing;
    this.$<HTMLElement>(".pane").inert = drawer && !this.open;     // a closed drawer is off screen, so keep it out of the tab order
    if (showing !== this.#wasOpen) {
      this.#wasOpen = showing;
      if (showing) {
        this.#restore = rememberFocus();
        this.#trap = new AbortController();
        trapFocus(this.$(".pane"), AbortSignal.any([this.#trap.signal, this.signal]));
        this.$<HTMLElement>(".close").focus();
      } else {
        this.#trap?.abort();
        this.#trap = null;
        this.#restore?.();
        this.#restore = null;
      }
      this.emit("dl-toggle", { open: showing });
    }
  }

  /** Column or drawer, following the screen width. */
  #watchScreen(): void {
    this.#watch?.abort();
    this.#watch = new AbortController();
    const width = this.num("breakpoint", 1100);
    this.#query = matchMedia(`(min-width: ${width}px)`);
    const apply = () => { this.setAttribute("data-mode", this.#query?.matches ? "column" : "drawer"); if (this.rendered) this.update(); };
    this.#query.addEventListener("change", apply, { signal: this.#watch.signal });
    apply();
  }

  #dismiss(): void {
    if (this.mode !== "drawer" || !this.open) return;
    this.close();
    this.emit("dl-close");
  }
}

DlSidebar.define();
