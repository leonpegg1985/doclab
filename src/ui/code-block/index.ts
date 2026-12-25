import { DlElement } from "../element";
import { copyText } from "../element/clipboard";
import "../icon-button";
import { highlight, toLines } from "./highlight";
import type { Highlighter, Token } from "./highlight";
import html from "./code-block.html?raw";
import css from "./code-block.css?raw";

export type { Highlighter, Token, TokenType } from "./highlight";

/**
 * <dl-code-block language="js" filename="app.js">const x = 1;</dl-code-block>
 * Code in a box with a copy button. The code is the element's text (shown exactly as written, never as HTML), or the `code` property, which suits streaming:
 * set it again as more text arrives. Attributes: language (a label only; there is no syntax colouring), filename, wrap (wrap long lines), lines (line numbers),
 * max-height (any CSS length; the code scrolls), no-copy (no copy button), no-highlight (no colouring).
 * Colours: the language is coloured by a small built-in highlighter (JavaScript, TypeScript, JSON, Python, shell, CSS, SQL, HTML/XML, C-like languages); replace it with
 * DlCodeBlock.highlighter. Style with --dl-code-keyword, --dl-code-string, --dl-code-comment, --dl-code-number, --dl-code-literal, --dl-code-tag, --dl-code-attr, --dl-code-variable.
 * Parts: block, bar, language, filename, copy, pre, code.
 * Methods: copy(). Events: dl-copy, with detail { ok } (false when the browser refused).
 */
export class DlCodeBlock extends DlElement {
  /** Colours the code. The built-in one knows common languages; set your own (code, language) => tokens | null, or null for no colour at all. */
  static highlighter: Highlighter | null = highlight;

  static override tag = "dl-code-block";
  static override html = html;
  static override css = css;
  static override observed = ["language", "filename", "lines", "max-height", "no-copy", "no-highlight"] as const;

  #code: string | null = null;
  #watcher = new MutationObserver(() => { if (this.#code === null) this.update(); });
  #reset = 0;

  get language(): string { return this.str("language"); }
  set language(value: string) { this.setStr("language", value); }
  get filename(): string { return this.str("filename"); }
  set filename(value: string) { this.setStr("filename", value); }
  /** The code that is shown: what was set, else the element's own text (one leading and one trailing line break are dropped). */
  get code(): string { return this.#code ?? (this.textContent ?? "").replace(/^\n/, "").replace(/\n[ \t]*$/, ""); }
  set code(value: string) {
    this.#code = String(value);
    if (this.rendered) this.update();
  }

  async copy(): Promise<boolean> {
    const ok = await copyText(this.code);
    const button = this.$("dl-icon-button");
    window.clearTimeout(this.#reset);
    if (ok) { button.setAttribute("icon", "check"); button.setAttribute("label", "Copied"); }
    this.#reset = window.setTimeout(() => { button.setAttribute("icon", "copy"); button.setAttribute("label", "Copy code"); }, 1400);
    this.emit("dl-copy", { ok });
    return ok;
  }

  override ready(): void { this.$("dl-icon-button").addEventListener("click", () => { void this.copy(); }); }
  override connected(): void { this.#watcher.observe(this, { childList: true, characterData: true, subtree: true }); }
  override disconnected(): void { this.#watcher.disconnect(); window.clearTimeout(this.#reset); }

  override update(): void {
    const code = this.$(".code"), pre = this.$(".pre"), text = this.code;
    this.$(".lang").textContent = this.language;
    this.$(".file").textContent = this.filename;
    this.$("dl-icon-button").hidden = this.bool("no-copy");
    this.$(".bar").hidden = !this.language && !this.filename && this.bool("no-copy");
    pre.setAttribute("aria-label", this.filename || (this.language ? `${this.language} code` : "Code"));
    pre.style.maxHeight = this.str("max-height");
    const tokens = this.bool("no-highlight") ? null : DlCodeBlock.highlighter?.(text, this.language) ?? null;
    const nodes = (list: readonly Token[]): Node[] => list.map(t => {
      if (t.type === "plain") return document.createTextNode(t.text);
      const s = document.createElement("span"); s.className = `tok-${t.type}`; s.textContent = t.text; return s;
    });
    if (this.bool("lines")) {
      const lines = toLines(tokens ?? [{ type: "plain", text }]);
      code.replaceChildren(...lines.map(line => { const s = document.createElement("span"); s.className = "line"; s.append(...(line.length ? nodes(line) : [document.createTextNode("\u200b")])); return s; }));
    } else code.replaceChildren(...(tokens ? nodes(tokens) : [document.createTextNode(text)]));
  }
}

DlCodeBlock.define();
