// Chat / page / project views and the reader.
import { $ } from "../core/dom.js";
import { ed } from "../docs/editor/state.js";
import { labelOf, lastSeg } from "../docs/layout.js";
import { enterProject } from "../project/create.js";
import { state } from "../state.js";
import { closeDrawers } from "./drawers.js";

export function openReader(d) {
  setView("doc");
  $("readerTitle").textContent = labelOf(d, lastSeg(d.name));
  closeDrawers();
}
state.view = "chat", state.logScroll = 0, state.logStick = true, state.viewerScroll = 0;
export function applyView(restore = false) {
  const chatV = state.view === "chat", doc = state.view === "doc", pj = state.view === "project";
  const log = $("log"), viewer = $("viewer");
  if (!chatV && !log.hidden) { state.logScroll = log.scrollTop; state.logStick = log.scrollHeight - state.logScroll - log.clientHeight < 80; }
  if (!doc && !$("reader").hidden) state.viewerScroll = viewer.scrollTop;
  log.hidden = !chatV;
  $("composer").hidden = !chatV;
  $("reader").hidden = !doc || ed.open || !state.current;
  $("editor").hidden = !doc || !ed.open;
  $("docEmpty").hidden = !(doc && !ed.open && !state.current);
  $("project").hidden = !pj;
  for (const [id, on] of [["tabChat", chatV], ["tabDoc", doc], ["tabProject", pj]]) {
    $(id).classList.toggle("on", on);
    $(id).setAttribute("aria-selected", String(on));
  }
  $("tabDoc").classList.toggle("dirty", ed.open && ed.dirty);
  if (chatV) {
    $("tabChat").classList.remove("unread");
    requestAnimationFrame(() => { log.scrollTop = state.logStick ? log.scrollHeight : state.logScroll; });
  } else if (doc && restore && !$("reader").hidden) {
    requestAnimationFrame(() => { viewer.scrollTop = state.viewerScroll; });
  }
  if (pj) enterProject();
}
export function setView(v, restore = false) { state.view = v; applyView(restore); }
// mirror download progress into the thin bar under the header
const syncTop = () => {
  $("topbar").hidden = $("dl").hidden;
  $("topProg").style.width = $("dlTotal").style.width || "0";
};
export const mo = new MutationObserver(syncTop);
