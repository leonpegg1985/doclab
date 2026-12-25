import { live } from "../chat/history-panel.js";
import { chat, openChat } from "../chat/session.js";
import { $ } from "../core/dom.js";
import { chatPutMany, chatsAll } from "../db/chats.js";
import { projectPut, projectsDel } from "../db/projects.js";
import { createOrUpdateProject, enterProject } from "./create.js";
import { buildPreview, langOfPath, safePath } from "./project.js";
import { refreshProjectButtons } from "./session.js";
import { downloadProject, renderPjFiles, renderProject, saveProjectFile, selectPjFile, showInChat } from "./view.js";
import { state } from "../state.js";
import { ask, showMenu, warn } from "../ui/dialogs.js";

$("pjSel").onchange = async () => { if (state.pjDirty) await saveProjectFile(); state.project = state.pjList.find(p => p.id === $("pjSel").value) || null; state.pjFile = null; renderProject(); };
$("pjBack").onclick = () => { $("pjMain").dataset.pane = "files"; };
$("pjShow").onclick = () => state.project.files[state.pjFile]?.msg != null && showInChat(state.project.chatId, state.project.files[state.pjFile].msg);
$("pjSave").onclick = saveProjectFile;
$("pjText").oninput = () => { state.pjDirty = true; $("pjState").textContent = "● Unsaved"; };
$("pjText").onblur = () => { if (state.pjDirty) saveProjectFile(); };
$("pjText").onkeydown = e => {
  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const t = e.target; t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end");
    t.dispatchEvent(new Event("input"));
  }
};
$("project").addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveProjectFile(); } });
$("pjCreate").onclick = () => createOrUpdateProject(chat);
$("pjPreview").onclick = async () => {
  if (state.pjDirty) await saveProjectFile();
  const html = buildPreview(state.project.files);
  if (!html) return warn("Nothing to preview", "Add an HTML file (for example index.html) to preview the project.");
  $("pvFrame").srcdoc = html;
  $("pvDlg").showModal();
};
$("pvClose").onclick = () => $("pvDlg").close();
$("pvDlg").onclose = () => { $("pvFrame").srcdoc = ""; };
$("pjMenu").onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  showMenu([
    { label: "＋ New file…", run: async () => {
        const v = await ask({ title: "New file", fields: [{ id: "p", label: "Path (e.g. src/app.js)" }], ok: "Create" });
        const p = safePath(v?.p || "");
        if (!p) return;
        if (Object.hasOwn(state.project.files, p)) return warn("File exists", `${p} already exists.`);
        state.project.files[p] = { content: "", lang: langOfPath(p), msg: null, t: Date.now(), versions: [] };
        state.pjFile = p; state.project.updated = Date.now(); await projectPut(state.project); renderPjFiles(); selectPjFile(p);
      } },
    { label: "Add code from this chat…", run: () => createOrUpdateProject(chat) },
    { label: "Rename project…", run: async () => {
        const v = await ask({ title: "Rename project", fields: [{ id: "n", label: "Name", value: state.project.name }] });
        if (!v?.n.trim()) return;
        state.project.name = v.n.trim(); state.project.updated = Date.now(); await projectPut(state.project); enterProject();
      } },
    { sep: true },
    { label: "Download as zip", run: () => downloadProject(false) },
    { label: "Download zip with chat transcript", run: () => downloadProject(true) },
    ...(state.project.chatId && state.project.chatId !== chat.id ? [{ label: "Open linked chat", run: () => openChat(state.project.chatId) }] : []),
    { sep: true },
    { label: "Delete project…", danger: true, run: async () => {
        if (!(await ask({ title: "Delete project?", message: `${state.project.name}\n${Object.keys(state.project.files).length} file(s) will be deleted. The chat is kept.`, ok: "Delete", danger: true }))) return;
        const id = state.project.id;
        await projectsDel([id]);
        for (const cc of (await chatsAll()).filter(x => x.projectId === id)) { const lc = live(cc); delete lc.projectId; await chatPutMany([lc]); }
        state.project = null; state.pjFile = null; state.pjDirty = false; localStorage.removeItem("pjId");
        refreshProjectButtons(); enterProject();
      } },
  ], r.right - 230, r.bottom + 4);
};
