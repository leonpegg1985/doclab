// The knowledge graph view.
import { $, mkEl } from "../core/dom.js";
import { egoGraph, layout as kgLayout, relatedTo } from "./graph.js";
import { kgState } from "./graph-build.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { closeDrawers } from "../ui/drawers.js";

export let kgCur = null, kgPos = new Map(), kgView = null;
export function kgRenderStats() {
  if ($("kgPanel").hidden) return;
  const s = kgState.graph?.stats;
  $("kgStats").textContent = kgState.building ? (kgState.status || "Building…")
    : s ? `${s.docs} pages · ${s.concepts} concepts · ${s.links} links (${s.linked} pages connected) · ${kgState.status}` : "No graph yet. Add some documentation.";
}
export function openKg(id) {
  closeDrawers();
  $("kgPanel").hidden = false;
  $("kgUseSearch").checked = localStorage.kgSearch !== "false";
  $("kgUseChat").checked = localStorage.kgChat !== "false";
  kgRenderStats();
  const start = id || kgCur || (state.current && kgState.graph?.docs.has(state.current) ? "d:" + state.current : null);
  if (start) showKgNode(start); else { $("kgInfo").textContent = "Search for a page or concept to explore its neighbourhood."; kgView = null; kgDraw(); }
}
export function closeKg() { $("kgPanel").hidden = true; }
export function showKgNode(id) {
  const g = kgState.graph;
  if (!g) return;
  const ego = egoGraph(g, id);
  if (!ego) return;
  kgCur = id;
  const cv = $("kgCanvas");
  const w = cv.clientWidth || 360, h = cv.clientHeight || 300;
  kgPos = kgLayout(ego.nodes, ego.edges, w, h);
  kgView = ego;
  kgDraw();
  const info = $("kgInfo");
  info.innerHTML = "";
  const node = ego.nodes[0];
  info.append(mkEl("b", "", node.label));
  if (node.type === "doc") {
    const name = id.slice(2), open = mkEl("button", "", "Open page");
    open.style.marginLeft = "8px";
    open.onclick = () => { closeKg(); show(name); };
    info.append(open);
    const r = relatedTo(g, name);
    for (const [label, ids] of [["Links to", r.out.map(n => "d:" + n)], ["Linked from", r.in.map(n => "d:" + n)], ["Part of", r.parent ? ["d:" + r.parent] : []], ["Subpages", r.children.map(n => "d:" + n)], ["Similar", r.similar.map(s => "d:" + s.name)], ["Concepts", r.concepts.map(t => "c:" + t)]])
      if (ids.length) kgChips(info, label, ids.slice(0, 12));
  } else {
    const c = g.concepts.get(id.slice(2));
    kgChips(info, `Mentioned in ${c.docs.size} page${c.docs.size === 1 ? "" : "s"}`, [...c.docs].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n]) => "d:" + n));
  }
}
function kgChips(parent, label, ids) {
  const g = kgState.graph, row = mkEl("div", "rel");
  row.append(mkEl("span", "pk", label));
  const box = mkEl("span", "pv");
  for (const id of ids) {
    const a = mkEl("a", "chip", id.startsWith("d:") ? g.docs.get(id.slice(2))?.title || id.slice(2) : id.slice(2));
    a.href = "#"; a.onclick = e => { e.preventDefault(); showKgNode(id); };
    box.append(a);
  }
  row.append(box); parent.append(row);
}
function kgDraw() {
  const cv = $("kgCanvas"), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const x = cv.getContext("2d");
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, w, h);
  if (!kgView) return;
  x.lineWidth = 1;
  for (const e of kgView.edges) {
    const a = kgPos.get(e.a), b = kgPos.get(e.b);
    if (!a || !b) continue;
    x.strokeStyle = e.kind === "similar" ? "#3a4a66" : e.kind === "part of" ? "#4a6a4a" : "#3a4150";
    x.setLineDash(e.kind === "similar" ? [4, 4] : []);
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
  }
  x.setLineDash([]);
  x.font = "11px system-ui, sans-serif";
  x.textAlign = "center";
  kgView.nodes.forEach((n, i) => {
    const p = kgPos.get(n.id), r = i === 0 ? 9 : 6;
    x.fillStyle = n.type === "doc" ? "#6ea8ff" : "#e0b341";
    x.beginPath(); x.arc(p.x, p.y, r, 0, 2 * Math.PI); x.fill();
    if (i === 0) { x.strokeStyle = "#e6e8ee"; x.lineWidth = 2; x.stroke(); }
    const label = n.label.length > 24 ? n.label.slice(0, 23) + "…" : n.label;
    x.fillStyle = "#e6e8ee";
    x.fillText(label, p.x, p.y + r + 12);
  });
}
