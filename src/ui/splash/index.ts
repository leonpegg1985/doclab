import { DlElement } from "../element";
import "../progress";
import html from "./splash.html?raw";
import css from "./splash.css?raw";

export type SplashState = "loading" | "warn" | "fail";

/**
 * <dl-splash heading="DocLab" text="Starting…" value="6"><img slot="logo" src="/icon.svg" alt=""></dl-splash>
 * A full-screen loading screen: logo, title, a progress bar and a line of status text. Attributes: heading, text, value (0 to 100; missing means unknown, an animated bar),
 * state ("loading" default, "warn" amber text and bar, "fail" red), contained (fill the parent instead of the window), done (fades it out; see finish()).
 * Slots: "logo" (an image) and "actions" (buttons such as Retry, shown only when present). Parts: splash, card, logo, title, bar, text, actions.
 * Methods: setProgress(value, text?), warn(text), fail(text), finish(). Events: dl-done when it has faded out; it is then hidden.
 */
export class DlSplash extends DlElement {
  static override tag = "dl-splash";
  static override html = html;
  static override css = css;
  static override observed = ["heading", "text", "value", "state", "done"] as const;

  #finishing = 0;

  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get text(): string { return this.str("text"); }
  set text(value: string) { this.setStr("text", value); }
  get state(): SplashState { const s = this.str("state", "loading"); return s === "warn" || s === "fail" ? s : "loading"; }
  set state(value: SplashState) { this.setStr("state", value); }
  get value(): number | null { return this.hasAttribute("value") ? Math.min(100, Math.max(0, this.num("value", 0))) : null; }

  /** Moves the bar (null: unknown) and, when given, changes the text. */
  setProgress(value: number | null, text?: string): void {
    this.setStr("value", value === null ? null : String(value));
    if (text !== undefined) this.text = text;
  }
  warn(text: string): void { this.state = "warn"; this.text = text; }
  fail(text: string): void { this.state = "fail"; this.text = text; }
  /** Fades the splash out, hides it and sends dl-done. */
  finish(): void { this.setAttribute("done", ""); }

  override ready(): void { this.root.addEventListener("slotchange", () => this.update()); }

  override update(): void {
    const state = this.state, bar = this.$("dl-progress"), value = this.value;
    this.$(".title").textContent = this.heading;
    this.$(".text").textContent = this.text;
    if (value === null) bar.removeAttribute("value"); else bar.setAttribute("value", String(value));
    bar.setAttribute("label", this.heading || "Loading");
    if (state === "loading") bar.removeAttribute("variant"); else bar.setAttribute("variant", state === "fail" ? "danger" : "warn");
    this.$(".logo").classList.toggle("has-logo", !!this.querySelector(':scope > [slot="logo"]'));
    this.$(".actions").classList.toggle("has-actions", !!this.querySelector(':scope > [slot="actions"]'));
    if (this.bool("done") && !this.#finishing && !this.hidden) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.#finishing = window.setTimeout(() => { this.hidden = true; this.#finishing = 0; this.emit("dl-done"); }, reduce ? 0 : 300);
    }
  }
  override disconnected(): void { window.clearTimeout(this.#finishing); this.#finishing = 0; }
}

DlSplash.define();
