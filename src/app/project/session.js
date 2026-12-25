// The current coding project.
import { chat } from "../chat/session.js";
import { $ } from "../core/dom.js";
import { state } from "../state.js";

state.project = null, state.pjFile = null, state.pjDirty = false, state.pjList = [];
export function refreshProjectButtons() {
  $("tabProject").classList.toggle("linked", !!chat.projectId);
  document.querySelectorAll("#log .pjbtn").forEach(b => {
    const n = Number(b.dataset.n), s = n === 1 ? "" : "s";
    b.textContent = chat.projectId ? `📁 Add ${n} file${s} to project` : `📁 Create project (${n} file${s})`;
  });
}
