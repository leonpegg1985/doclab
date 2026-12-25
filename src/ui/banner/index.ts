import { DlElement } from "../element";
import "../icon";
import "../icon-button";
import html from "./banner.html?raw";
import css from "./banner.css?raw";

export type BannerLevel = "info" | "warn" | "error";
const ICONS: Record<BannerLevel, string> = { info: "info", warn: "warning", error: "error" };

/**
 * <dl-banner level="warn" heading="Offline" dismissible timeout="8000">Using cached pages.</dl-banner>
 * Slots: default (the message) and "action" (a button). Parts: banner, icon, title, message, close. The icon follows the level (info, warning, error).
 * Events: dl-dismiss (the banner hid itself). timeout is in milliseconds; 0 or missing means it stays.
 */
export class DlBanner extends DlElement {
  static override tag = "dl-banner";
  static override html = html;
  static override css = css;
  static override observed = ["level", "heading", "dismissible", "timeout"] as const;

  #timer: ReturnType<typeof setTimeout> | undefined;

  get level(): BannerLevel {
    const l = this.str("level", "info");
    return l === "warn" || l === "error" ? l : "info";
  }
  set level(value: BannerLevel) { this.setStr("level", value); }
  get heading(): string { return this.str("heading"); }
  set heading(value: string) { this.setStr("heading", value); }
  get dismissible(): boolean { return this.bool("dismissible"); }
  set dismissible(on: boolean) { this.setBool("dismissible", on); }

  /** Shows the banner again (and restarts its timeout). */
  show(): void { this.hidden = false; this.#startTimer(); }
  /** Hides the banner and tells listeners. */
  dismiss(): void {
    clearTimeout(this.#timer);
    if (this.hidden) return;
    this.hidden = true;
    this.emit("dl-dismiss");
  }

  override ready(): void {
    this.$("dl-icon-button").addEventListener("click", () => this.dismiss());
  }

  override update(): void {
    this.$(".banner").setAttribute("role", this.level === "info" ? "status" : "alert");
    this.$(".icon").setAttribute("name", ICONS[this.level]);
    this.$(".title").textContent = this.heading;
    this.$("dl-icon-button").hidden = !this.dismissible;
    this.#startTimer();
  }

  override disconnected(): void { clearTimeout(this.#timer); }

  #startTimer(): void {
    clearTimeout(this.#timer);
    const ms = this.num("timeout");
    if (ms > 0 && !this.hidden && this.isConnected) this.#timer = setTimeout(() => this.dismiss(), ms);
  }
}

DlBanner.define();
