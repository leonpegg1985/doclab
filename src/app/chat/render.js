// Chat messages and answer rendering.
import { $ } from "../core/dom.js";
import { show } from "../docs/viewer.js";
import { renderModels } from "../llm/switcher.js";
import { state } from "../state.js";

state.history = [];
/** The system prompt: answer from the excerpts, cite them as `[n]`, and say so when they do not contain the answer. Extensions can change it with the `chat:systemPrompt` hook. */
export const SYS = "You are a research assistant. Answer using the provided excerpts when present, cite sources as [n], and say so if they don't contain the answer. Excerpts marked Web come from a live web search; mention when you rely on them.";
// A source as <dl-message> wants it: a web address makes a link, anything else a button that sends dl-source.
const toSource = c => c.url ? { title: c.doc, url: c.url, kind: "web" } : { title: c.doc, detail: c.heading, kind: c.via === "graph" ? "graph" : "doc" };
/**
 * Adds an empty message (a `<dl-message>`) at the end of the chat log and scrolls to it. User messages are plain text; assistant messages are Markdown, get a copy button
 * and honour the "Show reasoning" setting. Clicking a page source in an assistant message opens that page at the cited passage.
 * @param {"user" | "bot"} cls Who is speaking.
 * @returns {HTMLElement} The message. Fill it with `renderOut()` (or set `.value` for a user message).
 * @example
 * const el = addMsg("bot");
 * renderOut(el, "A <think>hmm</think> closure keeps its scope [1].", sources);
 */
export function addMsg(cls) {
  const d = document.createElement("dl-message");
  d.setAttribute("author", cls === "user" ? "user" : "assistant");
  if (cls !== "user") d.setAttribute("copyable", "");
  if ($("log").classList.contains("hide-think")) d.setAttribute("hide-reasoning", "");
  d.addEventListener("dl-source", e => {
    const c = d.srcs?.[e.detail.index];
    if (!c) return;
    const hl = c.text.split("\n").find(x => x.trim() && !x.startsWith("#"))?.trim().slice(0, 40);
    show(c.doc, hl);
  });
  $("log").append(d);
  $("log").scrollTop = 1e9;
  return d;
}
/** Shows the model's output in a message: the text (with its <think> part, which <dl-message> folds away) and the sources it used. */
/**
 * Shows the model's output in a message. Call it as often as text arrives: the message folds the `<think>…</think>` part into a Reasoning section,
 * formats the rest as Markdown, and lists the sources under it. Sources are only redrawn when the list itself changed.
 * @param {HTMLElement} el A message made by `addMsg("bot")`.
 * @param {string} raw Everything the model has written so far, tags included.
 * @param {Array<{ doc: string, heading?: string, url?: string, text: string, via?: string }>} [srcs] The retrieved sources, numbered in order.
 */
export function renderOut(el, raw, srcs) {
  el.value = raw;
  if (el.srcs !== srcs) { el.srcs = srcs || []; el.sources = el.srcs.map(toSource); }
}
/** Puts a button or note in the row under a message. */
/**
 * Puts a button or note in the row under a message (the message's `actions` slot).
 * @param {HTMLElement} el The message.
 * @param {HTMLElement} node What to add.
 * @returns {HTMLElement} `node`.
 * @example
 * addAction(el, mkEl("span", "src", "412 tokens · 18.2 tok/s"));
 */
export function addAction(el, node) { node.slot = "actions"; el.append(node); return node; }
/**
 * Switches the chat between "answering" and "ready": the composer shows Stop instead of Send and locks its text box, the Chat tab shows a busy mark,
 * and the model list is drawn again (models cannot be switched while answering).
 * @param {boolean} b
 */
export function setBusy(b) {
  state.generating = b;
  $("tabChat").classList.toggle("busy", b);
  $("msgBox").busy = b;
  renderModels();
}
