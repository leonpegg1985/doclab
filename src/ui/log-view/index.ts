import { DlElement } from "../element";
import html from "./log-view.html?raw";
import css from "./log-view.css?raw";

export interface LogEntry {
  /** Milliseconds since 1970 (Date.now()). */
  t: number;
  /** "log", "info", "warn", "error", "debug" or any name you use. */
  level: string;
  /** Where it came from (for example "app" or "worker"). */
  src?: string;
  text: string;
}

const DEFAULT_LEVELS = ["log", "info", "warn", "error"];
const AT_END = 24;                                  // pixels from the end that still count as "at the end"
const clock = (t: number) => new Date(t).toISOString().slice(11, 23);

/**
 * <dl-log-view levels="log info warn error" hide-src="worker" max="500" style="height: 300px"></dl-log-view>
 * logView.add({ t: Date.now(), level: "error", src: "app", text: "Something failed" })
 * A scrolling log such as the debug console. It keeps the last `max` entries (default 500), shows the ones that pass the filters, and follows the newest entry
 * while you are at the bottom; scroll up to read and a "↓ Latest" button appears. Text is shown as plain text, with line breaks kept and long lines wrapped.
 * Attributes: levels (the levels to show, separated by spaces or commas; default "log info warn error"), hide-src (sources to hide, same format), max.
 * Methods: add(entry), addAll(entries), clear(), count(level?), text() (the shown entries as plain lines, for copying), scrollToEnd().
 * Properties: entries (everything kept, also what is filtered out). Parts: log, latest. Give the element a height; the log scrolls inside it.
 */
export class DlLogView extends DlElement {
  static override tag = "dl-log-view";
  static override html = html;
  static override css = css;
  static override observed = ["levels", "hide-src", "max"] as const;

  #entries: LogEntry[] = [];
  #follow = true;

  get entries(): readonly LogEntry[] { return this.#entries; }
  get max(): number { return Math.max(1, Math.floor(this.num("max", 500))); }
  set max(value: number) { this.setStr("max", String(value)); }
  /** The levels that are shown. */
  get levels(): Set<string> {
    const list = this.str("levels").split(/[\s,]+/).filter(Boolean);
    return new Set(this.hasAttribute("levels") ? list : DEFAULT_LEVELS);
  }
  set levels(value: Iterable<string>) { this.setStr("levels", [...value].join(" ")); }
  /** The sources that are hidden. */
  get hiddenSources(): Set<string> { return new Set(this.str("hide-src").split(/[\s,]+/).filter(Boolean)); }

  add(entry: LogEntry): void {
    this.#entries.push(entry);
    while (this.#entries.length > this.max) this.#entries.shift();
    if (!this.rendered || !this.#shown(entry)) return;
    const stick = this.#follow, log = this.#log;
    log.append(this.#row(entry));
    while (log.childElementCount > this.max) log.firstElementChild?.remove();
    if (stick) this.scrollToEnd();
  }
  addAll(entries: Iterable<LogEntry>): void { for (const entry of entries) this.add(entry); }
  clear(): void {
    this.#entries = [];
    if (this.rendered) this.#log.replaceChildren();
    this.#follow = true;
    if (this.rendered) this.$(".latest").hidden = true;
  }
  /** How many entries are kept at a level, or in all when no level is given (filters do not matter). */
  count(level?: string): number { return level === undefined ? this.#entries.length : this.#entries.filter(e => e.level === level).length; }
  /** The shown entries as lines of text: "12:34:56.789 ERROR [worker] message". */
  text(): string { return this.#entries.filter(e => this.#shown(e)).map(e => this.#line(e)).join("\n"); }
  scrollToEnd(): void {
    const log = this.#log;
    log.scrollTop = log.scrollHeight;
    this.#follow = true;
    this.$(".latest").hidden = true;
  }

  get #log(): HTMLElement { return this.$(".log"); }

  override ready(): void {
    this.#log.addEventListener("scroll", () => {
      const log = this.#log;
      this.#follow = log.scrollHeight - log.scrollTop - log.clientHeight < AT_END;
      this.$(".latest").hidden = this.#follow;
    });
    this.$(".latest").addEventListener("click", () => this.scrollToEnd());
  }

  override update(): void {
    const log = this.#log, filter = this.#entries.filter(e => this.#shown(e)).slice(-this.max);
    log.replaceChildren(...filter.map(e => this.#row(e)));
    this.scrollToEnd();
  }

  #shown(e: LogEntry): boolean { return this.levels.has(e.level) && !(e.src && this.hiddenSources.has(e.src)); }
  #line(e: LogEntry): string { return `${clock(e.t)} ${e.level.toUpperCase()} ${e.src === "worker" ? "[worker] " : ""}${e.text}`; }

  #row(e: LogEntry): HTMLElement {
    const row = document.createElement("div");
    row.className = `row lv-${e.level.replace(/[^\w-]/g, "")}`;
    const part = (cls: string, text: string) => { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; };
    row.append(part("time", clock(e.t)), part("level", e.level.toUpperCase()));
    if (e.src) row.append(part("src", `[${e.src}]`));
    row.append(part("text", e.text));
    return row;
  }
}

DlLogView.define();
