// Page properties display.
import { $, mkEl } from "../core/dom.js";
import { isUrl } from "../core/util.js";
import { renderList } from "./list.js";
import { resetSearchState } from "./openstate.js";
import { openDrawer } from "../ui/drawers.js";

function searchFor(q) {
  $("search").value = q;
  resetSearchState();
  renderList();
  openDrawer("docs");
}
function valueNode(k, v) {
  if (v === null || v === undefined || v === "") return mkEl("span", "", "—");
  if (typeof v === "boolean") { const c = mkEl("input"); c.type = "checkbox"; c.checked = v; c.disabled = true; return c; }
  if (Array.isArray(v) && v.every(x => x === null || typeof x !== "object")) {
    const w = mkEl("span");
    for (const x of v) {
      const isTag = /^tags?$/i.test(k);
      const c = mkEl("a", "chip", (isTag ? "#" : "") + String(x).replace(/^#/, ""));
      c.href = "#";
      c.onclick = e => { e.preventDefault(); searchFor(isTag ? "#" + String(x).replace(/^#/, "") : `${k.toLowerCase()}:${String(x).split(/\s+/)[0]}`); };
      w.append(c);
    }
    return w;
  }
  if (typeof v === "object") return mkEl("code", "", JSON.stringify(v));
  if (isUrl(v)) { const a = mkEl("a", "", v); a.href = v; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
  return mkEl("span", "", String(v));
}
export function buildProps(p) {
  const det = mkEl("details", "props");
  det.open = localStorage.propsOpen !== "false";
  det.ontoggle = () => { localStorage.propsOpen = det.open; };
  det.append(mkEl("summary", "", p.error ? "Properties (invalid YAML)" : `Properties (${Object.keys(p.meta).length})`));
  if (p.error) {
    det.append(mkEl("div", "perr", `Line ${p.error.line}: ${p.error.message}`), mkEl("pre", "", p.yaml));
    return det;
  }
  for (const [k, v] of Object.entries(p.meta)) {
    const row = mkEl("div", "prop");
    row.append(mkEl("span", "pk", k));
    const pv = mkEl("span", "pv");
    pv.append(valueNode(k, v));
    row.append(pv);
    det.append(row);
  }
  return det;
}
