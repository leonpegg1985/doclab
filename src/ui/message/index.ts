import { DlElement } from "../element";
import { copyText } from "../element/clipboard";
import "../icon";
import "../icon-button";
import "../markdown";
import type { DlMarkdown } from "../markdown";
import { splitReasoning } from "./reasoning";
import html from "./message.html?raw";
import css from "./message.css?raw";

export type MessageAuthor = "user" | "assistant" | "error" | "system";
export interface MessageSource {
  title: string;
  /** More detail, such as the section of a page. */
  detail?: string;
  /** A web address: the source is then a link that opens in a new tab. Without it the source is a button that sends dl-source. */
  url?: string;
  /** "web" shows a link icon, "graph" a sparkle. */
  kind?: "doc" | "web" | "graph";
}
const NAMES: Record<MessageAuthor, string> = { user: "You", assistant: "Assistant", error: "Error", system: "System" };

/**
 * <dl-message author="assistant" copyable></dl-message>   message.value = "<think>…</think> The **answer**"
 * One message of a conversation. Assistant messages are shown as Markdown (through <dl-markdown>, so configure that first) and their <think>…</think> part becomes a
 * collapsible "Reasoning" section that is open while the model is still thinking and closes when it is done (unless you opened or closed it yourself).
 * User, error and system messages are shown as plain text with line breaks kept.
 * Properties: value (the whole text, set again and again while streaming), sources (a list of MessageSource shown as numbered links under the answer).
 * Attributes: author ("assistant" default, "user", "error", "system"), streaming (a blinking caret), hide-reasoning (do not show the reasoning, only "Thinking…" while it lasts),
 * copyable (a copy button that copies the answer), label (accessible name; defaults to the author), flash (briefly highlights it; see flash()).
 * Slots: "actions" (buttons under the message). Parts: message, reasoning, thinking, text, answer, caret, sources, actions, copy.
 * Events: dl-copy with { ok }, dl-source with { index, source } when a source without a web address is clicked.
 */
export class DlMessage extends DlElement {
  static override tag = "dl-message";
  static override html = html;
  static override css = css;
  static override observed = ["author", "streaming", "hide-reasoning", "copyable", "label"] as const;

  #value = "";
  #sources: readonly MessageSource[] = [];
  #userOpen: boolean | null = null;      // what the reader chose for the reasoning section
  #expectOpen = false;                   // the state the code gave it, to tell the code's changes from the reader's
  #flashTimer = 0;

  get author(): MessageAuthor { const a = this.str("author", "assistant"); return a === "user" || a === "error" || a === "system" ? a : "assistant"; }
  set author(value: MessageAuthor) { this.setStr("author", value); }
  get streaming(): boolean { return this.bool("streaming"); }
  set streaming(on: boolean) { this.setBool("streaming", on); }
  get value(): string { return this.#value; }
  set value(text: string) { this.#value = String(text); if (this.rendered) this.#paint(); }
  get sources(): readonly MessageSource[] { return this.#sources; }
  set sources(list: readonly MessageSource[]) { this.#sources = [...list]; if (this.rendered) this.#paintSources(); }

  /** Highlights the message for a moment (for example after jumping to it). */
  flash(): void {
    window.clearTimeout(this.#flashTimer);
    this.removeAttribute("flash");
    void this.offsetWidth;
    this.setAttribute("flash", "");
    this.#flashTimer = window.setTimeout(() => this.removeAttribute("flash"), 1800);
  }

  override ready(): void {
    const details = this.$<HTMLDetailsElement>("details");
    details.addEventListener("toggle", () => { if (details.open !== this.#expectOpen) this.#userOpen = details.open; });
    this.$("dl-icon-button").addEventListener("click", async () => {
      const ok = await copyText(splitReasoning(this.#value).answer.trim());
      this.emit("dl-copy", { ok });
    });
    this.root.addEventListener("slotchange", () => this.update());
    this.$(".sources").addEventListener("click", event => {
      const button = (event.target as Element).closest<HTMLElement>("button[data-index]");
      if (!button) return;
      const index = Number(button.dataset["index"]);
      this.emit("dl-source", { index, source: this.#sources[index] });
    });
  }
  override disconnected(): void { window.clearTimeout(this.#flashTimer); }

  override update(): void {
    this.setAttribute("role", "article");
    this.setAttribute("aria-label", this.str("label", NAMES[this.author]));
    this.$("dl-icon-button").hidden = !this.bool("copyable");
    this.$(".caret").hidden = !this.streaming;
    this.$(".actions").classList.toggle("has-actions", this.bool("copyable") || !!this.querySelector(':scope > [slot="actions"]'));
    this.#paint();
    this.#paintSources();
  }

  #paint(): void {
    const markdown = this.author === "assistant";
    const { reasoning, answer, thinking } = markdown ? splitReasoning(this.#value) : { reasoning: "", answer: this.#value, thinking: false };
    const hide = this.bool("hide-reasoning"), details = this.$<HTMLDetailsElement>("details");
    const showReasoning = reasoning.trim() !== "" && !hide;
    details.hidden = !showReasoning;
    this.$(".think-text").textContent = reasoning.trim();
    if (showReasoning) {
      this.#expectOpen = this.#userOpen ?? thinking;
      if (details.open !== this.#expectOpen) details.open = this.#expectOpen;
    }
    this.$(".live").hidden = !(hide && thinking);
    const plain = this.$(".plain"), md = this.$<DlMarkdown>("dl-markdown");
    plain.hidden = markdown;
    md.hidden = !markdown;
    if (markdown) { if (md.value !== answer.trim()) md.value = answer.trim(); plain.textContent = ""; }
    else plain.textContent = this.#value;
  }

  #paintSources(): void {
    const box = this.$(".sources");
    box.hidden = this.#sources.length === 0;
    box.replaceChildren(...this.#sources.map((source, i) => {
      const label = `[${i + 1}] ${source.kind === "graph" ? "✦ " : ""}${source.title}${source.detail ? ` › ${source.detail}` : ""}`;
      if (source.url) {
        const a = document.createElement("a");
        a.className = "source"; a.href = source.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = label;
        return a;
      }
      const b = document.createElement("button");
      b.className = "source"; b.type = "button"; b.dataset["index"] = String(i); b.textContent = label;
      return b;
    }));
  }
}

DlMessage.define();
