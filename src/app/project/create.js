// Creates a project from a chat.
import { live } from "../chat/history-panel.js";
import { addAction } from "../chat/render.js";
import { chat } from "../chat/session.js";
import { mkEl } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { chatPutMany } from "../db/chats.js";
import { projectGet, projectPut, projectsAll } from "../db/projects.js";
import { uid } from "../docs/layout.js";
import { applyEntries, extractFiles, safePath, scanMessages, statusOf } from "./project.js";
import { refreshProjectButtons } from "./session.js";
import { renderProject, saveProjectFile } from "./view.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask, warn } from "../ui/dialogs.js";
import { setView } from "../ui/views.js";

export function addProjectButton(el, answer, idx) {
  const n = extractFiles(answer, idx).length;
  if (!n) return;
  const b = mkEl("dl-button", "pjbtn");
  b.dataset.n = n;
  b.onclick = () => createOrUpdateProject(chat, extractFiles(chat.messages[idx]?.content ?? answer, idx));
  addAction(el, b);
  refreshProjectButtons();
}
// Review the code files found in a chat, then create the chat's project or add to it.
export async function createOrUpdateProject(c0, entries = null) {
  const c = live(c0);
  const cands = entries || scanMessages(c.messages);
  if (!cands.length) return warn("No code files found", "No fenced code blocks with a file name or a recognisable language were found.");
  const existing = c.projectId ? await projectGet(c.projectId) : null;
  const rows = cands.map((e, i) => ({ ...e, i, status: statusOf(existing, e) }));
  const v = await ask({
    title: existing ? "Add code to project" : "Create project from chat",
    message: "Tick the files to include and adjust their paths. Later versions replace earlier ones; replaced content is kept in the file's version history.",
    ok: existing ? "Add to project" : "Create project",
    fields: [{ id: "name", label: "Project name", value: existing?.name || c.title }],
    setup: form => {
      const list = mkEl("div", "pjrows");
      for (const r of rows) {
        const row = mkEl("div", "pjrow");
        const cb = mkEl("input"); cb.type = "checkbox"; cb.name = "inc" + r.i; cb.checked = r.status !== "same";
        const mid = mkEl("div"), pi = mkEl("input"); pi.type = "text"; pi.name = "path" + r.i; pi.value = r.path;
        const lines = r.content.split("\n").length - 1;
        mid.append(pi, mkEl("div", "src", `${r.lang || "text"} · ${lines} line${lines === 1 ? "" : "s"}${r.msg != null ? " · message " + (r.msg + 1) : ""}` +
          `${r.versions > 1 ? ` · ${r.versions} versions, latest used` : ""}${r.guessed ? " · name guessed" : ""}`));
        row.append(cb, mid, mkEl("span", "tag" + (r.status === "same" ? "" : " ok"), r.status));
        list.append(row);
      }
      form.append(list);
    },
  });
  if (!v) return;
  const chosen = rows.filter(r => v["inc" + r.i]).map(r => ({ ...r, path: safePath(v["path" + r.i]) })).filter(r => r.path);
  if (!chosen.length) return;
  const p = existing || { id: uid(), name: "", chatId: c.id, created: Date.now(), updated: Date.now(), files: {} };
  p.name = v.name.trim() || p.name || c.title;
  const res = applyEntries(p, chosen);
  await projectPut(p);
  if (c.projectId !== p.id) { c.projectId = p.id; await chatPutMany([c]); }
  state.project = p; localStorage.pjId = p.id;
  hooks.emit(existing ? "project:updated" : "project:created", { id: p.id, ...res });
  refreshProjectButtons();
  if (state.view === "project") enterProject();
  showBanner({ level: "info", title: existing ? "Project updated" : "Project created", message: `${p.name}: ${res.added} added, ${res.updated} updated, ${res.same} unchanged.`,
    action: { label: "Open project", run: () => setView("project") }, timeout: 10000 });
}
export async function enterProject() {
  if (state.pjDirty) await saveProjectFile();
  state.pjList = (await projectsAll()).sort((a, b) => b.updated - a.updated);
  const find = id => id && state.pjList.find(x => x.id === id);
  state.project = find(chat.projectId) || find(state.project?.id) || find(localStorage.pjId) || null;
  renderProject();
}
