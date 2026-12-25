import { DlElement } from "../element";
import "../code-block";
import type { DlCodeBlock } from "../code-block";
import { renderMarkdown } from "./render";
import html from "./markdown.html?raw";
import css from "./markdown.css?raw";

/** The two functions that turn Markdown into safe HTML. The app supplies them (for example marked.parse and DOMPurify.sanitize). */
export interface MarkdownEngine {
  parse(markdown: string): string;
  sanitize(html: string): string;
}
let engine: MarkdownEngine | null = null;
export { renderMarkdown } from "./render";
const live = new Set<DlMarkdown>();

/**
 * <dl-markdown value="# Title"></dl-markdown>   or   <dl-markdown>**bold** text</dl-markdown>
 * Shows Markdown as formatted HTML. A small built-in converter is used by default: it escapes all text first and allows only safe link and image addresses, so it needs no sanitizer.
 * It handles headings, paragraphs, lists (also nested and numbered), quotes, tables, rules, fenced code, links, images, bold, italic, strikethrough and inline code.
 * For everything else call DlMarkdown.configure({ parse, sanitize }) once with a full converter (marked and DOMPurify, say); its HTML always goes through sanitize() before it is shown.
 * DlMarkdown.configure(null) goes back to the built-in converter.
 * The Markdown is the `value` property (best for streaming: set it again as text arrives and it re-renders at most once per frame), else the value attribute, else the element's own text.
 * Fenced code becomes <dl-code-block> (with its copy button) unless plain-code is set. Links to other sites open in a new tab; every link click first sends a cancelable dl-link
 * event, with detail { href, anchor }, so the app can handle its own links. Parts: content. Methods: flush() (render now).
 */
export class DlMarkdown extends DlElement {
  static override tag = "dl-markdown";
  static override html = html;
  static override css = css;
  static override observed = ["value", "plain-code"] as const;

  /** Sets (or with null removes) the Markdown converter for every <dl-markdown>. */
  static configure(next: MarkdownEngine | null): void {
    engine = next;
    for (const el of live) el.flush();
  }
  static get configured(): boolean { return engine !== null; }

  #value: string | null = null;
  #frame = 0;
  #watcher = new MutationObserver(() => { if (this.#value === null && !this.hasAttribute("value")) this.#schedule(); });

  get value(): string { return this.#value ?? (this.hasAttribute("value") ? this.str("value") : this.textContent ?? ""); }
  set value(markdown: string) {
    this.#value = String(markdown);
    this.#schedule();
  }
  /** Renders now instead of at the next frame. */
  flush(): void {
    window.cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    if (!this.rendered) return;
    const out = this.$(".md"), text = this.value;
    out.innerHTML = engine ? engine.sanitize(engine.parse(text.trim())) : renderMarkdown(text.replace(/^\n+|\s+$/g, ""));
    this.#enhance(out);
  }

  override ready(): void {
    this.$(".md").addEventListener("click", event => {
      const anchor = (event.target as Element).closest("a");
      if (!anchor) return;
      if (!this.emit("dl-link", { href: anchor.getAttribute("href") ?? "", anchor }, { cancelable: true })) event.preventDefault();
    });
  }
  override connected(): void { live.add(this); this.#watcher.observe(this, { childList: true, characterData: true, subtree: true }); }
  override disconnected(): void { live.delete(this); this.#watcher.disconnect(); window.cancelAnimationFrame(this.#frame); this.#frame = 0; }
  override update(): void { this.flush(); }

  #schedule(): void {
    if (!this.rendered || this.#frame) return;
    this.#frame = window.requestAnimationFrame(() => this.flush());
  }

  #enhance(root: HTMLElement): void {
    for (const a of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      if (/^https?:/i.test(a.getAttribute("href") ?? "")) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
    }
    for (const img of root.querySelectorAll("img")) img.loading = "lazy";
    if (this.bool("plain-code")) return;
    for (const pre of root.querySelectorAll("pre")) {
      const code = pre.querySelector(":scope > code");
      if (!code) continue;
      const block = document.createElement("dl-code-block") as DlCodeBlock;
      const lang = /(?:^|\s)language-([\w+#.-]+)/.exec(code.className)?.[1];
      if (lang) block.setAttribute("language", lang);
      block.code = (code.textContent ?? "").replace(/\n$/, "");
      pre.replaceWith(block);
    }
  }
}

DlMarkdown.define();
