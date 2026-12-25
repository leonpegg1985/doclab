// The knowledge graph view.
import { $, mkEl } from "../core/dom.js";
import { egoGraph, layout as kgLayout, relatedTo } from "./graph.js";
import { kgState } from "./graph-build.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { closeDrawers } from "../ui/drawers.js";

/**
 * The graph panel's current state: `kgCur` is the id of the node shown (`d:<page>` or `c:<concept>`), `kgView` its neighbourhood as drawn (from `egoGraph`).
 * Other modules read them as live bindings.
 */
export let kgCur = null, kgView = null;
/** Writes the status line of the graph panel (page, concept and link counts, or build progress). Does nothing while the panel is closed. */
export function kgRenderStats() {
  if (!$("kgPanel").open) return;
  const s = kgState.graph?.stats;
  $("kgStats").textContent = kgState.building ? (kgState.status || "Building…")
    : s ? `${s.docs} pages · ${s.concepts} concepts · ${s.links} links (${s.linked} pages connected) · ${kgState.status}` : "No graph yet. Add some documentation.";
}
/**
 * Opens the knowledge graph panel on a node: the given one, else the last one shown, else the open page, else just a prompt to search.
 * @param {string} [id] `d:<page name>` or `c:<concept>`.
 */
export function openKg(id) {
  closeDrawers();
  $("kgPanel").show();
  $("kgUseSearch").checked = localStorage.kgSearch !== "false";
  $("kgUseChat").checked = localStorage.kgChat !== "false";
  kgRenderStats();
  const start = id || kgCur || (state.current && kgState.graph?.docs.has(state.current) ? "d:" + state.current : null);
  if (start) showKgNode(start); else { $("kgInfo").textContent = "Search for a page or concept to explore its neighbourhood."; kgView = null; $("kgGraph").nodes = []; $("kgGraph").edges = []; }
}
/** Closes the graph panel. */
export function closeKg() { $("kgPanel").close(); }
/**
 * Shows one node's neighbourhood: draws it (laid out by `layout`, drawn by `<dl-graph>`, view reset), and fills the info under it with the node's name, an "Open page" button
 * and chips for what it links to, what links to it, its parent, subpages, similar pages and concepts. Does nothing for an unknown node or before the graph is built.
 * @param {string} id `d:<page name>` or `c:<concept>`.
 */
export function showKgNode(id) {
  const g = kgState.graph;
  if (!g) return;
  const ego = egoGraph(g, id);
  if (!ego) return;
  kgCur = id;
  // the app lays the neighbourhood out (force-directed); <dl-graph> draws it, and lets the user pan, zoom and pick a node
  const gr = $("kgGraph"), size = gr.size;
  kgView = ego;
  gr.nodes = ego.nodes;
  gr.edges = ego.edges;
  gr.focusId = ego.center;
  gr.positions = kgLayout(ego.nodes, ego.edges, size.w || 360, size.h || 300);
  gr.resetView();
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
