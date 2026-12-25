import { DlElement } from "../element";
import "../icon";
import "../icon-button";
import html from "./toast.html?raw";
import css from "./toast.css?raw";

export type ToastLevel = "info" | "ok" | "warn" | "error";
const ICONS: Record<ToastLevel, string> = { info: "info", ok: "success", warn: "warning", error: "error" };
const LEAVE_MS = 200;

/**
 * <dl-toast level="ok" heading="Saved" timeout="5000">The document was saved.</dl-toast>
 * A short message that goes away by itself. Normally you create one with <dl-toast-region>.show(), which stacks them in a corner of the screen.
 * Attributes: level ("info" default, "ok", "warn", "error"), heading, timeout (milliseconds until it closes itself; 0 or missing keeps it), closable ("false" hides the ✕).
 * Slots: default (the message) and "action" (a button; clicking it sends dl-action and closes the toast). Parts: toast, icon, title, message, actions, close.
 * The timer pauses while the pointer is over the toast or focus is inside it; Escape closes it. Warnings and errors are announced as alerts, the rest politely.
 * Events: dl-dismiss when it starts to close, dl-action. A dismissed toast removes itself from the page.
 */
export class DlToast extends DlElement {
  static override tag = "dl-toast";
  static override html = html;
  static override css = css;
  static override observed = ["level", "heading", "timeout", "closable"] as const;

  #timer = 0;
  #remaining = 0;
  #startedAt = 0;

  get level(): ToastLevel {
    const l = this.str("level", "info");
    return l === "ok" || l === "warn" || l === "error" ? l : "info";
  }
  set level(value: ToastLevel) { this.setStr("level", value); }
  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get closable(): boolean { return this.getAttribute("closable") !== "false"; }

  /** Closes the toast: it fades out and removes itself. */
  dismiss(): void {
    if (this.hasAttribute("leaving")) return;
    window.clearTimeout(this.#timer);
    this.setAttribute("leaving", "");
    this.emit("dl-dismiss");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => this.remove(), reduce ? 0 : LEAVE_MS);
  }

  override ready(): void {
    this.setAttribute("aria-atomic", "true");
    this.$("dl-icon-button").addEventListener("click", () => this.dismiss());
    this.addEventListener("click", event => {
      if (event.composedPath().some(n => n instanceof Element && n.getAttribute("slot") === "action")) { this.emit("dl-action"); this.dismiss(); }
    });
    this.addEventListener("keydown", event => { if (event.key === "Escape") this.dismiss(); });
    this.addEventListener("pointerenter", () => this.#pause());
    this.addEventListener("pointerleave", () => this.#resume());
    this.addEventListener("focusin", () => this.#pause());
    this.addEventListener("focusout", () => this.#resume());
    this.root.addEventListener("slotchange", () => this.update());
  }
  override connected(): void { this.#restart(); }
  override disconnected(): void { window.clearTimeout(this.#timer); }

  override attributeChanged(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChanged(name, oldValue, newValue);
    if (name === "timeout") this.#restart();
  }

  override update(): void {
    const level = this.level;
    this.$("dl-icon").setAttribute("name", ICONS[level]);
    this.$(".title").textContent = this.heading;
    this.$("dl-icon-button").hidden = !this.closable;
    this.$(".actions").classList.toggle("has-action", !!this.querySelector(':scope > [slot="action"]'));
    this.setAttribute("role", level === "warn" || level === "error" ? "alert" : "status");
  }

  #restart(): void {
    window.clearTimeout(this.#timer);
    this.#remaining = this.num("timeout", 0);
    this.#arm();
  }
  #arm(): void {
    window.clearTimeout(this.#timer);
    if (this.#remaining <= 0 || this.hasAttribute("leaving") || !this.isConnected) return;
    this.#startedAt = Date.now();
    this.#timer = window.setTimeout(() => this.dismiss(), this.#remaining);
  }
  #pause(): void {
    if (this.#remaining <= 0 || !this.#timer) return;
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    this.#remaining = Math.max(0, this.#remaining - (Date.now() - this.#startedAt));
  }
  #resume(): void {
    if (this.#timer || this.matches(":hover") || this.matches(":focus-within")) return;
    this.#arm();
  }
}

DlToast.define();
