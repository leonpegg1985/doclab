// Chat messages and answer rendering.
import { $ } from "../core/dom.js";
import { DOMPurify, marked } from "../core/libs.js";
import { show } from "../docs/viewer.js";
import { renderModels } from "../llm/switcher.js";
import { state } from "../state.js";

state.history = [];
export const SYS = "You are a research assistant. Answer using the provided excerpts when present, cite sources as [n], and say so if they don't contain the answer. Excerpts marked Web come from a live web search; mention when you rely on them.";
export function addMsg(cls) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  $("log").append(d);
  $("log").scrollTop = 1e9;
  return d;
}
export function renderOut(el, raw, srcs) {
  let think = "", ans = raw;
  const m = raw.match(/<think>([\s\S]*?)(<\/think>|$)/);
  if (m) { think = m[1]; ans = raw.replace(/<think>[\s\S]*?(<\/think>|$)/, ""); }
  el.innerHTML = "";
  if (think.trim()) {
    const d = document.createElement("details");
    d.className = "think";
    d.open = !raw.includes("</think>");
    d.innerHTML = "<summary>Reasoning</summary>";
    d.append(document.createTextNode(think.trim()));
    el.append(d);
  }
  if (raw.includes("<think>") && !raw.includes("</think>")) {
    const live = document.createElement("div");
    live.className = "live-think";
    live.textContent = "Thinking";
    el.append(live);
  }
  const a = document.createElement("div");
  a.innerHTML = DOMPurify.sanitize(marked.parse(ans.trim()));
  el.append(a);
  if (srcs?.length) {
    const s = document.createElement("div");
    s.className = "src";
    srcs.forEach((c, i) => {
      const l = document.createElement("a");
      l.style.color = "var(--acc)";
      if (c.url) {
        l.href = c.url; l.target = "_blank"; l.rel = "noopener noreferrer";
        l.textContent = `[${i + 1}] 🌐 ${c.doc}  `;
      } else {
        l.href = "#";
        l.textContent = `[${i + 1}] ${c.via === "graph" ? "✦ " : ""}${c.doc} › ${c.heading}  `;
      }
      l.onclick = e => {
        if (c.url) return;
        e.preventDefault();
        const hl = c.text.split("\n").find(x => x.trim() && !x.startsWith("#"))?.trim().slice(0, 40);
        show(c.doc, hl);
      };
      s.append(l);
    });
    el.append(s);
  }
}
export function setBusy(b) {
  state.generating = b;
  $("tabChat").classList.toggle("busy", b);
  $("send").hidden = b;
  $("stop").hidden = !b;
  $("q").disabled = b;
  renderModels();
}
