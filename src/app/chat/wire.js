// Wires the chat view: the message box, the model list, title editing, the options, the chat history panel and its import/export.
import { exportPayload, mergeImported, parseImport } from "./chats.js";
import { closeChatEdit, openChatEdit, renderModelSelect, updateChatHead } from "./head.js";
import { closeChats, download, live, openChats, renderChatList, stamp } from "./history-panel.js";
import { syncOptsFlag } from "./options.js";
import { send } from "./send.js";
import { busyWarn, newChat, startFreshChat } from "./session.js";
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { chatPutMany, chatsAll, chatsDel } from "../db/chats.js";
import { projMap, projectsPutMany } from "../db/projects.js";
import { uid } from "../docs/layout.js";
import { switchModel } from "../llm/switcher.js";
import { worker } from "../llm/worker-client.js";
import { projectFromExport } from "../project/project.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask, showMenu, warn } from "../ui/dialogs.js";

// <dl-composer> is the message box: Enter (not on touch screens) or its Send button sends dl-send, Stop sends dl-stop.
// The text is cleared by send() once the model is ready, so a failed load keeps what was typed.
$("msgBox").addEventListener("dl-send", e => { e.preventDefault(); send(); });
$("msgBox").addEventListener("dl-stop", () => worker?.postMessage({ type: "interrupt" }));
$("modelSel").onchange = async e => {
  await switchModel(Number(e.target.value));
  renderModelSelect();
};
$("chatLabel").onclick = openChatEdit;
$("chatEdit").addEventListener("focusout", e => { if (!$("chatEdit").contains(e.relatedTarget)) closeChatEdit(true); });
$("chatTitleIn").onkeydown = e => {
  if (e.key === "Enter") { e.preventDefault(); closeChatEdit(true); $("chatLabel").focus(); }
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeChatEdit(false); $("chatLabel").focus(); }
};
$("modelSel").addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); closeChatEdit(false); $("chatLabel").focus(); } });
$("modelSel").addEventListener("change", () => setTimeout(() => closeChatEdit(true), 0));
["chat:saved", "chat:new", "chat:switched"].forEach(n => hooks.on(n, () => updateChatHead()));
$("useDocs").addEventListener("change", syncOptsFlag);
$("autoWeb").addEventListener("change", syncOptsFlag);
syncOptsFlag();
$("openChats").onclick = openChats;
$("chatNew").onclick = () => { newChat(); closeChats(); };
$("chatSearch").oninput = renderChatList;
$("chatMenu").onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  showMenu([
    { label: "Import chats…", run: () => $("chatImportFile").click() },
    { label: "Export all as JSON", run: async () => {
        const all = (await chatsAll()).map(live);
        if (!all.length) return warn("Nothing to export", "There are no saved chats yet.");
        const pm = await projMap();
        download(`doclab-chats-${stamp()}.json`, JSON.stringify(exportPayload(all, x => pm.get(x.projectId)), null, 2));
      } },
    { sep: true },
    { label: "Delete all chats…", danger: true, run: async () => {
        if (state.generating) return busyWarn();
        const all = await chatsAll();
        const v = await ask({ title: "Delete all chats?", message: `${all.length} chat(s) will be permanently deleted. Export them first if you want a backup.`, ok: "Delete all", danger: true });
        if (!v) return;
        await chatsDel(all.map(c => c.id));
        startFreshChat();
        renderChatList();
      } },
  ], r.right - 220, r.bottom + 4);
};
$("chatImportFile").onchange = async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const { chats, invalid } = parseImport(await f.text(), uid);
    if (!chats.length) throw new Error("The file contains no usable chats.");
    const existing = new Map((await chatsAll()).map(c => [c.id, live(c)]));
    const r = mergeImported(existing, chats, uid);
    const newProjects = [];
    const recs = r.toPut.map(({ project: sp, ...rec }) => {
      if (sp) { const pr = projectFromExport(sp, rec.id, uid); rec.projectId = pr.id; newProjects.push(pr); }
      return rec;
    });
    await chatPutMany(recs);
    if (newProjects.length) await projectsPutMany(newProjects);
    renderChatList();
    showBanner({
      level: invalid ? "warn" : "info", title: "Chats imported",
      message: `${r.added} added, ${r.copied} added as copies, ${r.skipped} already present` + (newProjects.length ? `, ${newProjects.length} project(s) restored` : "") + (invalid ? `, ${invalid} invalid skipped.` : "."),
      timeout: 8000,
    });
  } catch (err) { showBanner({ level: "error", title: "Couldn't import chats", message: err.message }); }
};
