// Shows a page.
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { DOMPurify, marked } from "../core/libs.js";
import { leaveEditor } from "./editor/editor.js";
import { ed } from "./editor/state.js";
import { appendRelated } from "./graph-build.js";
import { renderList } from "./list.js";
import { parseDoc } from "./meta.js";
import { revealDoc } from "./openstate.js";
import { buildProps } from "./properties-view.js";
import { state } from "../state.js";
import { openReader } from "../ui/views.js";

/**
 * Opens a page in the reader: renders its Markdown (extensions may change it first through `doc:markdown`; the result is sanitised), shows its properties above it
 * and its knowledge-graph relations below it, reveals it in the tree and switches to the page view. If another page is being edited, it asks about unsaved changes first.
 * Announces `doc:rendered` and `doc:opened`.
 * @param {string} name The page's name.
 * @param {string} [hl] Text to find and highlight in the page (used when opening a cited source).
 * @example
 * show("research/closures", "A closure captures variables");
 */
export function show(name, hl) {
  if (ed.open && ed.name !== name) { leaveEditor().then(ok => { if (ok) show(name, hl); }); return; }
  const d = state.docs.find(x => x.name === name);
  if (!d) return;
  state.current = name;
  openReader(d);
  revealDoc(name);
  const parsed = parseDoc(d.text);
  d._meta = parsed.meta;
  const md = hooks.filterSync("doc:markdown", parsed.kind ? parsed.body : d.text, { name });
  $("viewer").innerHTML = DOMPurify.sanitize(marked.parse(md));
  if (parsed.kind) $("viewer").prepend(buildProps(parsed));
  appendRelated(name);
  $("viewer").scrollTop = 0;
  if (hl) {
    const w = document.createTreeWalker($("viewer"), NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const i = n.data.indexOf(hl);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + hl.length);
      const m = document.createElement("mark");
      r.surroundContents(m);
      m.scrollIntoView({ block: "center" });
      break;
    }
  }
  hooks.emit("doc:rendered", { name, el: $("viewer") });
  hooks.emit("doc:opened", { name });
  renderList();
}
