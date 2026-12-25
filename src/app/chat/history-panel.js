// The chat history panel.
import { chatText, chatToMarkdown, exportPayload, relTime } from "./chats.js";
import { updateChatHead } from "./head.js";
import { busyWarn, chat, openChat, startFreshChat } from "./session.js";
import { $, mkEl } from "../core/dom.js";
import { slugify } from "../core/util.js";
import { chatPutMany, chatsAll, chatsDel } from "../db/chats.js";
import { projMap } from "../db/projects.js";
import { createOrUpdateProject } from "../project/create.js";
import { state } from "../state.js";
import { ask, showMenu } from "../ui/dialogs.js";
import { closeDrawers } from "../ui/drawers.js";

/** Opens the chat history panel with an empty search and the list drawn. */
export function openChats() { closeDrawers(); $("chatSearch").value = ""; $("chatPanel").show(); renderChatList(); }
/** Closes the chat history panel. */
export function closeChats() { $("chatPanel").close(); }
/** Draws the saved chats, newest first, filtered by the search box (`chatText`); each row opens its chat, and its ⋯ menu offers rename, project, export and delete. */
export async function renderChatList() {
  const all = await chatsAll();
  const q = $("chatSearch").value.trim().toLowerCase();
  const list = all.filter(c => !q || chatText(c).includes(q)).sort((a, b) => b.updated - a.updated);
  const box = $("chatList");
  box.innerHTML = "";
  if (!list.length) {
    box.append(mkEl("div", "src", q ? "No chats match your search." : "No saved chats yet. Conversations are saved here automatically."));
    return;
  }
  for (const c of list) {
    const row = mkEl("div", "chatrow" + (c.id === chat.id ? " on" : ""));
    const main = mkEl("div", "cmain");
    const first = c.messages.find(m => m.role === "assistant")?.content || c.messages[0]?.content || "";
    main.append(
      mkEl("b", "", c.title),
      mkEl("div", "src", first.replace(/\s+/g, " ").slice(0, 90)),
      mkEl("div", "src", `${c.messages.length} messages · ${relTime(c.updated)}${c.model ? " · " + c.model : ""}${c.projectId ? " · 📁 project" : ""}`),
    );
    const more = mkEl("button", "more cmore", "⋯");
    more.setAttribute("aria-label", "Chat actions");
    more.onclick = e => { e.stopPropagation(); const r = more.getBoundingClientRect(); showMenu(chatMenuItems(c), r.left - 180, r.bottom + 4); };
    row.onclick = () => openChat(c.id);
    row.append(main, more);
    box.append(row);
  }
}
/**
 * Saves text as a file by clicking a temporary link.
 * @param {string} name The file name.
 * @param {string} text The contents.
 * @param {string} [type] The MIME type. Default `"application/json"`.
 * @example
 * download(`${slugify(chat.title)}.md`, chatToMarkdown(chat), "text/markdown");
 */
export function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** Today's date as `YYYY-MM-DD`, for file names such as `doclab-chats-2026-12-25.json`. */
export const stamp = () => new Date().toISOString().slice(0, 10);
/** The chat on screen when `c` is the same chat (it may have unsaved changes the stored copy lacks), otherwise `c` itself. */
export const live = c => (c.id === chat.id ? chat : c);
function chatMenuItems(c0) {
  const c = live(c0);
  return [
    { label: "Rename", run: async () => {
        const v = await ask({ title: "Rename chat", fields: [{ id: "t", label: "Title", value: c.title }] });
        const t = v?.t.trim();
        if (!t) return;
        c.title = t; c.titleSet = true; await chatPutMany([c]);
          if (c.id === chat.id) { chat.title = t; chat.titleSet = true; updateChatHead(); }
          renderChatList();
      } },
    { label: "Create project from chat…", run: () => createOrUpdateProject(c) },
    { label: "Export as JSON", run: async () => { const pm = await projMap(); download(`${slugify(c.title)}.json`, JSON.stringify(exportPayload([c], x => pm.get(x.projectId)), null, 2)); } },
    { label: "Export as Markdown", run: async () => { const pm = await projMap(); download(`${slugify(c.title)}.md`, chatToMarkdown(c, pm.get(c.projectId)), "text/markdown"); } },
    { sep: true },
    { label: "Delete", danger: true, run: async () => {
        if (state.generating && c.id === chat.id) return busyWarn();
        const v = await ask({ title: "Delete this chat?", message: c.title + (c.projectId ? "\nIts linked coding project is kept." : ""), ok: "Delete", danger: true });
        if (!v) return;
        await chatsDel([c.id]);
        if (c.id === chat.id) startFreshChat();
        renderChatList();
      } },
  ];
}
