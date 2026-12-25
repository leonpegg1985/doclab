// The project view.
import { chatToMarkdown } from "../chat/chats.js";
import { download, live } from "../chat/history-panel.js";
import { chat, openChat } from "../chat/session.js";
import { $, mkEl } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { slugify } from "../core/util.js";
import { writeZip } from "../core/zip.js";
import { chatGet } from "../db/chats.js";
import { projectPut } from "../db/projects.js";
import { projectZipEntries, safePath, scanMessages } from "./project.js";
import { state } from "../state.js";
import { ask, showMenu, warn } from "../ui/dialogs.js";
import { setView } from "../ui/views.js";

export async function renderProject() {
  const sel = $("pjSel");
  sel.innerHTML = "";
  for (const p of state.pjList) { const o = mkEl("option", "", p.name); o.value = p.id; sel.append(o); }
  sel.value = state.project?.id || "";
  sel.disabled = !state.pjList.length;
  for (const id of ["pjMain", "pjLink"]) $(id).hidden = !state.project;
  $("pjPreview").hidden = $("pjMenu").hidden = !state.project;
  $("pjEmpty").hidden = !!state.project;
  if (!state.project) {
    const n = scanMessages(chat.messages).length;
    $("pjEmptyMsg").textContent = n
      ? `This chat contains ${n} code file${n === 1 ? "" : "s"} you can turn into a project.`
      : "No project yet. Ask for some code in the chat, then create a project from the answer.";
    $("pjCreate").hidden = !n;
    return;
  }
  localStorage.pjId = state.project.id;
  const lc = state.project.chatId ? await chatGet(state.project.chatId) : null;
  const link = $("pjLink");
  link.replaceChildren(mkEl("span", "", lc ? `Linked chat: ${lc.title}` : "The linked chat was deleted"));
  if (lc && lc.id !== chat.id) { const b = mkEl("button", "", "Open chat"); b.onclick = () => openChat(lc.id); link.append(" ", b); }
  else if (lc) link.append(" · this chat");
  renderPjFiles();
}
export function renderPjFiles() {
  const box = $("pjFiles");
  box.innerHTML = "";
  const paths = Object.keys(state.project.files).sort();
  if (!Object.hasOwn(state.project.files, state.pjFile || "")) state.pjFile = paths[0] || null;
  const dirs = new Set();
  for (const path of paths) {
    const segs = path.split("/");
    let d = "";
    segs.slice(0, -1).forEach((s, i) => {
      d = d ? d + "/" + s : s;
      if (!dirs.has(d)) { dirs.add(d); const row = mkEl("div", "pjf dir"); row.style.setProperty("--d", i); row.append(mkEl("span", "", "📁"), mkEl("span", "nm", s)); box.append(row); }
    });
    const row = mkEl("div", "pjf" + (path === state.pjFile ? " on" : ""));
    row.dataset.path = path;
    row.style.setProperty("--d", segs.length - 1);
    const more = mkEl("button", "more cmore", "⋯");
    more.setAttribute("aria-label", "File actions");
    more.onclick = e => { e.stopPropagation(); const r = more.getBoundingClientRect(); showMenu(fileMenu(path), r.left - 170, r.bottom + 4); };
    row.append(mkEl("span", "", "📄"), mkEl("span", "nm", segs.at(-1)), mkEl("span", "src", `${(state.project.files[path].content.length / 1024).toFixed(1)} KB`), more);
    row.onclick = async () => { if (state.pjDirty) await saveProjectFile(); selectPjFile(path); };
    box.append(row);
  }
  if (!paths.length) box.append(mkEl("div", "src", "This project has no files. Use ⋯ → New file."));
  if (state.pjFile) selectPjFile(state.pjFile, false); else { $("pjText").value = ""; $("pjText").disabled = true; $("pjPath").textContent = ""; $("pjSrc").textContent = ""; $("pjShow").hidden = true; $("pjSave").disabled = true; }
}
export function selectPjFile(path, openPane = true) {
  state.pjFile = path;
  const f = state.project.files[path];
  $("pjText").disabled = false; $("pjSave").disabled = false;
  $("pjText").value = f.content;
  state.pjDirty = false;
  $("pjState").textContent = "";
  $("pjPath").textContent = path;
  $("pjSrc").textContent = f.msg != null ? `From message ${f.msg + 1} of the linked chat` : "Created or edited in the project";
  $("pjShow").hidden = f.msg == null || !state.project.chatId;
  if (openPane) $("pjMain").dataset.pane = "editor";
  document.querySelectorAll("#pjFiles .pjf[data-path]").forEach(r => r.classList.toggle("on", r.dataset.path === path));
}
export async function saveProjectFile() {
  if (!state.project || !state.pjFile || !Object.hasOwn(state.project.files, state.pjFile)) return;
  const f = state.project.files[state.pjFile], val = $("pjText").value, now = Date.now();
  if (val !== f.content) { f.versions = [{ content: f.content, t: f.t, msg: f.msg ?? null }, ...(f.versions || [])].slice(0, 20); f.content = val; f.t = now; }
  state.project.updated = now;
  await projectPut(state.project);
  state.pjDirty = false;
  $("pjState").textContent = "Saved ✓";
  hooks.emit("project:updated", { id: state.project.id, paths: [state.pjFile] });
}
export async function showInChat(chatId, msgIdx) {
  if (chatId !== chat.id) { await openChat(chatId); if (chat.id !== chatId) return; }
  setView("chat", true);
  requestAnimationFrame(() => {
    const el = $("log").children[msgIdx];
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1700);
  });
}
function fileMenu(path) {
  const f = state.project.files[path];
  return [
    ...(f.msg != null && state.project.chatId ? [{ label: "Show in chat", run: () => showInChat(state.project.chatId, f.msg) }] : []),
    { label: "Rename…", run: async () => {
        const v = await ask({ title: "Rename file", fields: [{ id: "p", label: "Path", value: path }] });
        const np = safePath(v?.p || "");
        if (!np || np === path) return;
        if (Object.hasOwn(state.project.files, np)) return warn("File exists", `${np} already exists.`);
        if (state.pjDirty) await saveProjectFile();
        state.project.files[np] = state.project.files[path]; delete state.project.files[path];
        if (state.pjFile === path) state.pjFile = np;
        state.project.updated = Date.now(); await projectPut(state.project); renderPjFiles();
      } },
    { label: "Version history…", run: async () => {
        if (state.pjDirty) await saveProjectFile();
        const vers = state.project.files[path].versions || [];
        if (!vers.length) return warn("No earlier versions", "This file has not been replaced or edited yet.");
        const v = await ask({ title: "Restore a version", message: "The current content is kept as a version.", ok: "Restore",
          fields: [{ id: "i", type: "select", label: "Version", value: "0", options: vers.map((x, i) => [String(i), `${new Date(x.t).toLocaleString()}${x.msg != null ? " · message " + (x.msg + 1) : ""} · ${x.content.split("\n").length - 1} lines`]) }] });
        if (!v) return;
        const old = vers[Number(v.i)], cur = state.project.files[path];
        cur.versions = [{ content: cur.content, t: cur.t, msg: cur.msg ?? null }, ...vers.filter((_, i) => i !== Number(v.i))].slice(0, 20);
        Object.assign(cur, { content: old.content, t: Date.now() });
        state.project.updated = Date.now(); await projectPut(state.project); selectPjFile(path, false);
      } },
    { label: "Copy contents", run: () => navigator.clipboard?.writeText(state.project.files[path].content) },
    { sep: true },
    { label: "Delete file", danger: true, run: async () => {
        if (!(await ask({ title: "Delete file?", message: path, ok: "Delete", danger: true }))) return;
        delete state.project.files[path];
        if (state.pjFile === path) { state.pjFile = null; state.pjDirty = false; }
        state.project.updated = Date.now(); await projectPut(state.project); renderPjFiles();
      } },
  ];
}
export async function downloadProject(withChat) {
  if (state.pjDirty) await saveProjectFile();
  let md = null;
  if (withChat && state.project.chatId) { const lc = await chatGet(state.project.chatId); if (lc) md = chatToMarkdown(live(lc)); }
  download(`${slugify(state.project.name)}.zip`, writeZip(projectZipEntries(state.project, md)), "application/zip");
}
