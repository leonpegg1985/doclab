// The current chat: create, switch, save.
import { updateChatHead } from "./head.js";
import { closeChats, renderChatList } from "./history-panel.js";
import { addMsg, renderOut } from "./render.js";
import { addSaveButton } from "./save.js";
import { $, mkEl } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { chatGet, chatPutMany } from "../db/chats.js";
import { uid } from "../docs/layout.js";
import { addProjectButton } from "../project/create.js";
import { refreshProjectButtons } from "../project/session.js";
import { state } from "../state.js";
import { warn } from "../ui/dialogs.js";
import { setView } from "../ui/views.js";

const mkChat = () => ({ id: uid(), title: "New chat", created: Date.now(), updated: Date.now(), model: null, messages: [] });
export let chat = mkChat();
const rebuildHistory = () => { state.history = chat.messages.map(m => ({ role: m.role, content: m.content })); };
export async function persistChat() {
  chat.updated = Date.now();
  await chatPutMany([chat]);
  hooks.emit("chat:saved", { id: chat.id });
  if (!$("chatPanel").hidden) renderChatList();
}
function renderChat() {
  const log = $("log");
  log.innerHTML = "";
  let q = "";
  for (const [idx, m] of chat.messages.entries()) {
    if (m.role === "user") { q = m.content; addMsg("user").textContent = m.content; continue; }
    const el = addMsg("bot"), raw = m.raw ?? m.content, srcs = m.sources || [];
    renderOut(el, raw, srcs);
    if (m.stats) { const st = mkEl("div", "src", m.stats); el.append(st); }
    addSaveButton(el, q, raw, srcs, { label: m.model || "the model" });
    addProjectButton(el, m.content, idx);
    state.ext.decorateMessage(el, { question: q, answer: m.content, sources: srcs });
  }
  state.logStick = true;
  log.scrollTop = log.scrollHeight;
  refreshProjectButtons();
}
export function startFreshChat() {
  chat = mkChat();
  localStorage.chatId = chat.id;
  state.history = [];
  $("log").innerHTML = "";
  refreshProjectButtons();
  hooks.emit("chat:new", { id: chat.id });
}
export const busyWarn = () => warn("Busy", "Wait for the current answer to finish, or stop it, before switching chats.");
export function newChat() {
  if (state.generating || state.loading) return busyWarn();
  if (chat.messages.length) { startFreshChat(); if (!$("chatPanel").hidden) renderChatList(); }
  setView("chat", true);
  $("q").focus();
}
export async function openChat(id) {
  if (state.generating || state.loading) return busyWarn();
  if (id !== chat.id) {
    const c = await chatGet(id);
    if (!c) return;
    chat = c;
    localStorage.chatId = id;
    rebuildHistory();
    renderChat();
    hooks.emit("chat:switched", { id });
  }
  closeChats();
  setView("chat", true);
}
export async function initChats() {
  const id = localStorage.chatId, c = id ? await chatGet(id) : null;
  if (c) { chat = c; rebuildHistory(); renderChat(); } else { chat = mkChat(); localStorage.chatId = chat.id; }
  updateChatHead();
}
