import { closeChats } from "../chat/history-panel.js";
import { dbg } from "../core/debug.js";
import { $ } from "../core/dom.js";
import { ed } from "../docs/editor/state.js";
import { closeKg, openKg } from "../docs/graph-view.js";
import { pickDir, pickFiles } from "../docs/import.js";
import { rebuildIndex } from "../docs/library.js";
import { setAll } from "../docs/list.js";
import { opNewFolder, opNewGroup, opNewPage } from "../docs/operations.js";
import { closeLocalModels } from "../llm/local-models.js";
import { closeModelEditor } from "../llm/model-editor.js";
import { cachedIds } from "../llm/switcher.js";
import { openWeb } from "../search/panel.js";
import { closeExplorer } from "../settings/data-explorer.js";
import { closeSettings } from "../settings/storage-panel.js";
import { state } from "../state.js";
import { hideBanner, showBanner } from "./banner.js";
import { collectState, copyText, dbgOn, dbgRender, dbgRow, dbgTab, dbgVisible, logText, renderState, updateBadge } from "./debug-panel.js";
import { hideMenu, showMenu } from "./dialogs.js";
import { closeDrawers, openDrawer } from "./drawers.js";
import { mo, setView } from "./views.js";

$("bannerClose").onclick = hideBanner;
document.addEventListener("pointerdown", e => { if (!e.target.closest("#ctxMenu, .more, #docMenu")) hideMenu(); }, true);
addEventListener("scroll", hideMenu, true);
addEventListener("offline", async () => {
  const cached = await cachedIds();
  if (!cached.has(state.models[state.active].id) && state.loadedId !== state.models[state.active].id)
    showBanner({
      level: "warn", title: "You're offline",
      message: "The selected model isn't downloaded yet. Pick an 'offline ready' model.",
    });
});
addEventListener("online", () => {
  if (!$("banner").hidden && $("bannerTitle").textContent === "You're offline") hideBanner();
});
$("openDocs").onclick = () => openDrawer("docs");
$("openModels").onclick = () => openDrawer("models");
$("scrim").onclick = closeDrawers;
document.querySelectorAll("[data-close]").forEach(b => b.onclick = closeDrawers);
addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!$("chatPanel").hidden && !document.querySelector("dialog[open]")) { closeChats(); return; }
  if (!$("kgPanel").hidden && !document.querySelector("dialog[open]")) { closeKg(); return; }
  if (!$("dxPanel").hidden && !document.querySelector("dialog[open]")) { closeExplorer(); return; }
  if (!$("lmPanel").hidden && !document.querySelector("dialog[open]")) { closeLocalModels(); return; }
  if (!$("mePanel").hidden && !document.querySelector("dialog[open]")) { closeModelEditor(); return; }
  if (!$("setPanel").hidden && !document.querySelector("dialog[open]")) { closeSettings(); return; }
  if ((state.view === "doc" && !ed.open || state.view === "project") && !document.querySelector("dialog[open]") && !document.querySelector(".pane.open")) setView("chat", true);
  closeDrawers();
});
mo.observe($("dl"), { attributes: true, attributeFilter: ["hidden"] });
mo.observe($("dlTotal"), { attributes: true, attributeFilter: ["style"] });
dbg.subs.add(e => {
  updateBadge();
  if ($("dbg").hidden || $("dbgConsole").hidden) return;
  if (e === null) return dbgRender();
  if (!dbgVisible(e)) return;
  const box = $("dbgLog");
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.append(dbgRow(e));
  while (box.childElementCount > 500) box.firstChild.remove();
  if (stick) box.scrollTop = box.scrollHeight;
});
updateBadge();
document.querySelectorAll("#dbgHead .tab").forEach(b => b.onclick = () => dbgTab(b.dataset.tab));
$("openDebug").onclick = () => { closeDrawers(); $("dbg").hidden = false; dbgTab(state.dbgTabName); };
$("dbgClose").onclick = () => { $("dbg").hidden = true; clearInterval(state.dbgTimer); };
document.querySelectorAll("#dbgTools [data-lv]").forEach(c => c.onchange = () => {
  c.checked ? dbgOn.add(c.dataset.lv) : dbgOn.delete(c.dataset.lv);
  dbgRender();
});
$("dbgWorker").onchange = e => { state.dbgWorker = e.target.checked; dbgRender(); };
$("dbgClear").onclick = () => dbg.clear();
$("dbgCopy").onclick = e => copyText(e.target, logText());
$("dbgSave").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([logText()], { type: "text/plain" }));
  a.download = `doclab-log-${Date.now()}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("dbgReport").onclick = async e => {
  const state = await collectState();
  copyText(e.target, JSON.stringify({ time: new Date().toISOString(), state, log: dbg.entries.slice(-100) }, null, 2));
};
$("dbgRefresh").onclick = renderState;
$("docMenu").onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  showMenu([
    { label: "＋ New page", run: () => opNewPage(null, "") },
    { label: "＋ New group", run: opNewGroup },
    { label: "＋ New folder", run: () => opNewFolder(null, "") },
    { sep: true },
    { label: "Import markdown files…", run: pickFiles },
    { label: "Import a folder…", run: pickDir },
    { label: "Web search…", run: openWeb },
    { sep: true },
    { label: "Expand all", run: () => setAll(true) },
    { label: "Collapse all", run: () => setAll(false) },
    { label: "Knowledge graph…", run: () => openKg() },
    { label: "Rebuild search index", run: rebuildIndex },
  ], r.right - 230, r.bottom + 4);
};
$("tabChat").onclick = () => setView("chat", true);
$("tabDoc").onclick = () => setView("doc", true);
$("tabProject").onclick = () => setView("project");
$("docEmptyBtn").onclick = () => openDrawer("docs");
