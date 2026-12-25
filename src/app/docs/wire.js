import { $, mkEl } from "../core/dom.js";
import { findNodes } from "./graph.js";
import { buildGraph, kgState } from "./graph-build.js";
import { closeKg, kgCur, kgView, showKgNode } from "./graph-view.js";
import { importFiles } from "./import.js";
import { renderList } from "./list.js";
import { resetSearchState } from "./openstate.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";

$("search").oninput = () => {
  if (!$("search").value.trim()) resetSearchState();
  clearTimeout(state.searchT);
  state.searchT = setTimeout(renderList, 150);
};
$("viewer").addEventListener("click", e => {
  const a = e.target.closest('a[href^="#doc:"]');
  if (!a) return;
  e.preventDefault();
  const key = decodeURIComponent(a.getAttribute("href").slice(5)).toLowerCase();
  const d = state.docs.find(x => x.name.toLowerCase() === key);
  d ? show(d.name) : showBanner({
    level: "info", title: "Page not imported",
    message: `${key} isn't in your library. Import it with the documentation importer.`, timeout: 5000,
  });
});
$("file").onchange = e => importFiles(e.target.files);
$("dir").onchange = e => importFiles(e.target.files);
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => { e.preventDefault(); importFiles(e.dataTransfer.files); });
// choosing a node in the picture (click, or Enter from the keyboard) shows that node's neighbourhood
$("kgGraph").addEventListener("dl-node-select", e => { if (e.detail.id !== kgCur) showKgNode(e.detail.id); });
addEventListener("resize", () => { if ($("kgPanel").open && kgView) showKgNode(kgCur); });
$("kgQ").oninput = () => {
  const box = $("kgSug"), g = kgState.graph;
  box.innerHTML = "";
  if (!g || !$("kgQ").value.trim()) return;
  for (const n of findNodes(g, $("kgQ").value, 8)) {
    const a = mkEl("a", "chip", (n.type === "doc" ? "📄 " : "◆ ") + n.label);
    a.href = "#"; a.onclick = e => { e.preventDefault(); $("kgQ").value = ""; box.innerHTML = ""; showKgNode(n.id); };
    box.append(a);
  }
};
$("kgRebuild").onclick = () => buildGraph(true);
$("kgUseSearch").onchange = e => { localStorage.kgSearch = e.target.checked; renderList(); };
$("kgUseChat").onchange = e => { localStorage.kgChat = e.target.checked; };
