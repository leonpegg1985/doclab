import { $ } from "../core/dom.js";
import { closeExplorer, dx, dxActivate, dxDelete, dxPaint, dxReload, dxRender, dxSrc } from "./data-explorer.js";
import { closeSettings, openSettings, renderSettings } from "./storage-panel.js";
import { hooks } from "../core/hooks.js";
import { folder, rescanFolder } from "../docs/folder-storage.js";
import { renderDocStoragePanel } from "./docs-storage-panel.js";
import { state } from "../state.js";

$("setBtn").onclick = openSettings;
$("setClose").onclick = closeSettings;
$("setPanel").onclick = e => { if (e.target === $("setPanel")) closeSettings(); };
$("setRefresh").onclick = renderSettings;
{
  // remember which sidebar sections are open
  const state = JSON.parse(localStorage.secOpen2 || "{}");
  document.querySelectorAll("#modelPane details[data-sec]").forEach(d => {
    if (d.dataset.sec in state) d.open = !!state[d.dataset.sec];
    d.addEventListener("toggle", () => { state[d.dataset.sec] = d.open; localStorage.secOpen2 = JSON.stringify(state); });
  });
}
$("dxTree").addEventListener("click", e => { const el = e.target.closest(".dxrow"); if (el) dxActivate(dx.rows[Number(el.dataset.i)]); });
$("dxTree").addEventListener("keydown", e => {
  const i = dx.rows.findIndex(r => r.id === dx.sel), r = dx.rows[i], go = j => {
    const n = dx.rows[Math.max(0, Math.min(dx.rows.length - 1, j))];
    if (n) { dx.sel = n.id; dxPaint(); $("dxTree").querySelector(".dxrow.sel")?.focus(); $("dxTree").querySelector(".dxrow.sel")?.scrollIntoView({ block: "nearest" }); }
  };
  if (e.key === "ArrowDown") go(i + 1);
  else if (e.key === "ArrowUp") go(i < 0 ? 0 : i - 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(dx.rows.length - 1);
  else if (e.key === "ArrowRight" && r?.expandable && !r.open) { dx.open.add(r.id); dxRender().then(() => $("dxTree").querySelector(".dxrow.sel")?.focus()); }
  else if (e.key === "ArrowLeft" && r) {
    if (r.expandable && r.open) { dx.open.delete(r.id); dxRender().then(() => $("dxTree").querySelector(".dxrow.sel")?.focus()); }
    else { let j = i - 1; while (j >= 0 && dx.rows[j].depth >= r.depth) j--; if (j >= 0) go(j); }
  }
  else if (e.key === "Enter" || e.key === " ") dxActivate(r);
  else if ((e.key === "Delete") && r?.ref && dxSrc.canDelete(r.ref)) dxDelete([r.ref], r.label);
  else return;
  e.preventDefault();
});
$("dxClose").onclick = closeExplorer;
$("dxRefresh").onclick = dxReload;
$("dxPanel").onclick = e => { if (e.target === $("dxPanel")) closeExplorer(); };
$("dxFilter").oninput = e => { clearTimeout(state.dxTimer); state.dxTimer = setTimeout(() => { dx.filter = e.target.value; dxRender(); }, 200); };

// the folder storage section follows the library, and pages edited outside the app are picked up when you come back to the tab
hooks.on("docs:changed", () => renderDocStoragePanel());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && folder.status === "connected" && Date.now() - folder.checkedAt > 5000) rescanFolder({ onlyIfChanged: true }).catch(e => console.warn("[folder] rescan failed:", e));
});
